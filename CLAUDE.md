# CLAUDE.md - Règles pour Claude Code

Arnod est une application de bureau de test d'API (remplaçant de SoapUI et Bruno).
Ce dépôt part du **squelette technique** décrit dans `docs/PRD-squelette.md` : Tauri 2,
frontend Vue 3 + TypeScript + Vite + Pinia, cœur natif Rust. Toute nouvelle
fonctionnalité part de cette base et respecte les règles ci-dessous.

Premier usage (arborescence, requêtes, environnements, vérifications, run) selon
`docs/plan-premier-usage.md`, terminé par `docs/plan-fin-premier-usage.md` (écran du run de la
maquette 1f, statuts de la barre latérale, échecs ignorables, e2e) ; section « Run et statuts ».
Restent la mesure de l'installeur et les écarts listés en fin de plan du premier usage.
Livré : projets et workspaces, selon `docs/plan-projets-workspaces.md` (maquettes dans
`docs/maquettes/`), puis workspaces en onglets selon `docs/plan-workspaces-onglets.md` ; voir la section « Projets et
workspaces ». Livré ensuite : fenêtres et zones selon `docs/plan-fenetres-zones.md` ; voir la
section « Fenêtres et zones ». Puis contrats de services selon `docs/plan-contrats-services.md`
(section « Contrats de services ») et format OpenCollection strict selon
`docs/plan-opencollection.md` (section « Format OpenCollection »), puis configuration d'un
endpoint selon `docs/plan-configuration-endpoint.md` (section « Configuration d'un endpoint ») et
barre latérale du projet selon `docs/plan-barre-laterale-projet.md` (section « Barre latérale du
projet »), puis résultat détachable selon `docs/plan-resultat-detachable.md` (section « Fenêtres et
zones »), puis accueil, catalogue des étapes et Non classés selon `docs/plan-accueil-non-classes.md`
et l'étude `docs/etude-catalogue-etapes.md` (section « Accueil, catalogue des étapes et Non
classés »), puis sélecteur de workspace et icônes des sections selon
`docs/plan-selecteur-workspace.md` (section « Projets et workspaces »), puis requêtes rangées dans
leur contrat selon `docs/plan-requetes-dans-contrats.md` (sections « Contrats de services » et
« Barre latérale du projet »), puis fin du premier usage selon `docs/plan-fin-premier-usage.md`
(section « Run et statuts »), puis suivi de la maquette selon `docs/plan-suivi-maquette.md`
(section « Maquette et état des écrans »), puis qualité visuelle de l'interface selon
`docs/plan-qualite-interface.md` (échelles du design system appliquées au code et à la maquette).
Un nouveau lot commence par un plan rédigé à partir de `docs/modele-plan.md`.

Livré ensuite : finalisation du MVP selon `docs/plan-finalisation-mvp.md` (lots A à L), puis la
version 1 de la maquette selon `docs/plan-v1.md` (apparence, raccourcis modifiables, historique des
envois ; section « Apparence, raccourcis et historique »).

**Prochain** : version 2 selon `docs/plan-v2.md` (recherche Ctrl+K, étiquettes partagées, ligne de
commande `arnod run`, synchronisation Git ; lots A à F en `claude/v2-<lot>`). Lots A à F livrés
(sections « Recherche », « Étiquettes partagées », « Ligne de commande », « Synchronisation ») ;
reste Q2 : enregistrer les applications OAuth d'Arnod pour la connexion par le navigateur.

Livré ensuite : version 4 selon `docs/plan-v4.md` (tests en schéma, étape script, jeux de données,
Avant / Après et propriétés des dossiers, templates, « Plus » ; scripts Bruno exécutés ; sans
l'import Postman, 2.3-d, livré ensuite selon `docs/plan-v4-postman.md`, section « Import
Postman ») : sections « Tests en schéma », « Scripts », « Jeux de données »,
« Avant / Après et propriétés » et « Templates ».

**Travail en cours** : qualité du MVP selon `docs/plan-qualite-mvp.md` (lots 0 et A à K en trois
vagues, règles R1 à R14), d'après l'audit `docs/audit-2026-11-mvp.md` (99 constats, preuves dans
`docs/audit-2026-11-mvp/preuves/`). Lot 0 livré : la maquette redessinée est la référence
(`docs/maquette-consignes-qualite.md`). Un lot = une branche `claude/qualite-<lot>` et une pull
request ; chaque constat se corrige avec son test de preuve, qui échoue avant et passe après (R1).
En parallèle, alignement du code sur la maquette selon `docs/plan-alignement-maquette.md` (écarts
`aligner: code` de `maquette-etat.yml`, cas AM1 à AM44, lots A à G en `claude/alignement-<lot>`,
entrelacés avec les lots I, J et T25 du plan de qualité, ordre au § 8). Le lot G retire les deux
derniers écarts : plus aucun écran n'a d'écart `aligner: code`.

Livré ensuite : étude des parcours utilisateurs `docs/etude-parcours-utilisateurs.md` (version
0.2 : moins de clics, écrans sans aides permanentes, motifs X1 à X13), maquette redessinée selon
elle, puis code aligné sur cette maquette (lots A1, A2, T1, T2, E, N, S, C et Y : éditeur, résultat,
arborescence et tests, environnements, navigation, démarrage et essais, contrats,
synchronisation). Puis barre latérale en bandes selon 1.2-h (section « Barre latérale du
projet »), dont plus aucun écart n'est `aligner: code` : toute section se déplie (chevron), sans
trait entre les sections ; la maquette suit.

**Refonte de l'ergonomie** (livrée), d'après l'analyse du 22 décembre 2026 : huit lots, une pull
request chacun (liste dans `docs/plan-creer-en-glissant.md`). Lot 1 « Créer en glissant » livré
(sections « Copier et déplacer », « Tests en schéma » et « Anomalies »). Les pages requête, test et
contrat sont refaites sur une même forme : une barre, une liste, un détail. Lot 2 « Requête
allégée » livré (section « Page d'une requête »). Lot 3 « Test sur une page » livré (section
« Page d'un test »). Lot 4 « Contrat sur une page » livré (section « Page d'un contrat »). Lot 5
« Accueil du projet » livré (section « Accueil d'un projet »). Lot 6 « Même barre, même style »
livré (section « Barre d'une page et contrôles communs »). Lot 7 « Recette courte » livré (section
« Recette en liste et détail » ; campagnes, exigences et anomalies prennent la même forme). Lot 8
« Glisser partout » livré (section « Glisser partout »). La barre latérale garde son organisation.

**Version 5** (en cours) : `docs/plan-v5.md` (SOAP, WS-Security, import SoapUI, mocks ; lots en
`claude/v5-<lot>`). Lots A à D livrés (sections « SOAP », « WS-Security », « Import SoapUI » et
« Mocks »).

**Version 6** (en cours) : `docs/plan-v6.md` (catalogue signé, moteur WASM, SQL, Batch, IHM,
enregistreur, Kafka, gRPC, SSH ; lots en `claude/v6-<lot>`). Lots A, B, B2, C1, D1, E1, F1 et G1 livrés
(sections « Catalogue des étapes signé », « Moteur WASM et nature SQL », « Nature Batch et étapes
du catalogue », « Étape IHM », « Nature Kafka », « Nature gRPC » et « SSH : Batch sur un serveur
et SFTP »).

**Version 7** (en cours) : `docs/plan-v7.md` (produits et versions, exigences, campagnes, étapes
manuelles, anomalies ; lots en `claude/v7-<lot>`). Lots A, B1, B2, C1, D1, E1 et E2 livrés (sections « Recette :
produits et versions », « Exigences », « Campagnes », « Étapes manuelles », « Anomalies » et « Outil
du fabricant »).

**Version 8** (en cours) : `docs/plan-v8.md` (critères de sortie et PV, tableau de bord, analyse
d'impact ; lots en `claude/v8-<lot>`). Lots A, B et C livrés (sections « Critères de sortie et PV »,
« Tableau de bord » et « Analyse d'impact »).

**Version 9** (en cours) : `docs/plan-v9.md` (agent, note de qualité, tests de sécurité, tests de
charge ; lots en `claude/v9-<lot>`). Lots A, B, C et D livrés (sections « Agent », « Note de qualité », « Tests de sécurité » et
« Tests de charge »).

**Version 3** (en cours) : `docs/plan-v3.md` (GraphQL, envoi de fichiers, WebSocket,
authentification avancée ; lots en `claude/v3-<lot>`). Lots B, A et C livrés : sections « Envoi de
fichiers », « GraphQL » et « WebSocket » ; lot D livré (sections « Certificat client » et
« Connexion OAuth 2 et NTLM »).

**Plan d'ensemble** : toutes les fonctions restantes de la maquette (V3, import Postman, V5 à V9)
selon `docs/plan-maquette-complete.md` ; chaque version reçoit son plan détaillé (`docs/plan-v<N>.md`)
et chaque lot sa branche `claude/v<N>-<lot>`, testé par `cargo test`, Vitest et l'aperçu Playwright
avant d'être poussé.

## Architecture

- **Le frontend ne contient aucune logique métier.** Il affiche l'état et appelle des
  commandes Rust typées. Le travail (HTTP, SOAP, mocks, scripts, assertions) se fait
  dans le cœur Rust.
- Chaîne d'appel : composant Vue → store Pinia (`src/stores/`) → `ipc` (`src/lib/ipc.ts`)
  → `invoke` → commande Rust (`src-tauri/src/commands/`).
- Les composants et les stores n'importent **jamais** `@tauri-apps/api/core` ni
  `@tauri-apps/api/event` : seul `src/lib/ipc.ts` appelle `invoke` et écoute les événements du
  cœur (`events`, `EVENTS`).
- Les commandes Rust vivent dans `src-tauri/src/commands/`, un fichier par domaine
  (`hello.rs`, plus tard `http.rs`, `mocks.rs`...).
- Le travail vit dans le cœur sans Tauri, `src-tauri/core/` (crate `arnod-core`, V2 lot C) : il
  ne dépend ni de Tauri ni d'une fenêtre (un test le vérifie), l'application et la ligne de
  commande s'en servent. Une tâche de fond de l'établi passe par `workbench::Spawner` (runtime de
  Tauri dans l'application) ; un changement à diffuser par `workbench::Notifier`. Une commande, une
  fenêtre, un menu ou une mise à jour restent dans l'application (`src-tauri/src/`), qui reprend
  les modules du cœur sous leur nom (`crate::tree`, `crate::workbench`…). Un type sérialisé du
  cœur dérive ts-rs sous la feature `ts` (`cfg_attr(feature = "ts", …)`), activée par les tests
  de l'application.
- Les types échangés sont écrits à la main dans `src/types/ipc.ts` et doivent refléter
  exactement la sérialisation serde (`#[serde(rename_all = "camelCase")]`). Vérifié (MA1) : chaque
  type sérialisé porte `#[cfg_attr(test, derive(ts_rs::TS))]` (ts-rs, dépendance de test
  seulement ; `feature = "ts"` dans le cœur) et, s'il s'appelle autrement côté interface,
  `#[cfg_attr(test, ts(rename = "…"))]` ;
  un champ `skip_serializing_if = "Option::is_none"` prend `ts(optional)`. `src-tauri/src/ts_mirror.rs`
  génère `tests/ipc/coeur.ts` (comparé par vue-tsc à `ipc.ts`) et `tests/ipc/echantillons.json`
  (sorties du vrai cœur que le faux cœur doit rendre à l'identique) ; après un changement :
  `ARNOD_IPC_ECRIRE=1 cargo test --lib ts_mirror`.
- Une commande qui peut échouer renvoie `Result<T, CommandError>` (`src-tauri/core/src/error.rs`) :
  `kind` donne la nature de l'erreur, `message` un texte en français prêt à afficher. Côté
  interface, `IpcError` reprend `kind` (ou `null` si la cause n'est pas une `CommandError`) et
  `message`. Une nouvelle nature s'ajoute à `CommandErrorKind` en Rust, dans `src/types/ipc.ts`
  et dans `COMMAND_ERROR_KINDS` (`src/lib/ipc.ts`) ; un test Rust vérifie la concordance.

### Ajouter une commande Rust

1. Écrire la fonction `#[tauri::command]` dans `src-tauri/src/commands/<domaine>.rs`
   (déclarer le module dans `commands/mod.rs`). Garder la logique dans des fonctions
   pures testables, la commande n'étant qu'une façade. Si elle peut échouer, elle renvoie
   `Result<T, CommandError>`.
2. L'enregistrer dans `tauri::generate_handler![...]` (`src-tauri/src/lib.rs`).
3. Ajouter son nom à `CommandName` et ses types dans `src/types/ipc.ts` (un test Rust vérifie
   que `CommandName` concorde avec `generate_handler!`, et les unions miroirs avec le Rust) ; un
   nouveau type sérialisé reçoit la dérivation ts-rs et `tests/ipc/coeur.ts` est régénéré.
4. L'exposer dans l'objet `ipc` de `src/lib/ipc.ts`.
5. Tester : `#[cfg(test)]` côté Rust (dont la forme JSON sérialisée, erreurs comprises),
   Vitest avec `mockIPC` côté frontend (`tests/`).
6. Si la commande a besoin d'un plugin ou d'une permission, l'ajouter dans
   `src-tauri/capabilities/default.json` avec le strict minimum.

## Arborescence

```
src/                    Frontend Vue
  main.ts               Création de l'app + Pinia
  App.vue               Démarrage : catalogue et fenêtres, puis fenêtre principale, de contenu ou
                        barre latérale détachée ; ou erreur bloquante
  styles.css            Thème clair/sombre (variables CSS), police système
  lib/ipc.ts            Wrapper typé autour d'invoke et des événements (seul point d'accès IPC)
  lib/format.ts         Formatage d'affichage
  lib/url.ts            Paramètres de chemin d'une adresse, pour l'affichage
  lib/steps.ts          Libellés des natures d'étape (familles, moteurs, règles), pour l'affichage
  lib/status.ts         Comptage d'affichage des statuts (✓ / ✕, « réussies / exécutées »)
  lib/shortcuts.ts      Raccourcis : touche pressée sous forme canonique, affichage, défauts
  lib/flow.ts           Libellés, résumés et marques des étapes d'un test (V4), pour l'affichage
  lib/flowLayout.ts     Disposition du schéma d'un test : nœuds, liens, renvois (pur)
  lib/editorTabs.ts     Onglets de l'envoi d'une requête et sections de son « ⋯ » (pur)
  lib/resultTabs.ts     Onglets de la réponse et sections de son « ⋯ », réponse dessous ou à côté (pur)
  lib/body.ts           Corps d'une requête vu par l'éditeur : variante vide, corps encore vide
  lib/valueDrag.ts      Valeur reçue en cours de glissé, refusée partout où rien ne la prend
  lib/requestDrag.ts    Requêtes, dossiers et sélections glissés : types, contenu, ce qui est saisi
  lib/dragEnd.ts        Fin d'un glissé, même quand l'élément saisi a quitté la page
  lib/droppedFiles.ts   Fichiers de l'explorateur déposés : refus au survol, lecture
  lib/recetteTargets.ts Exigences, campagnes et plans de test qui reçoivent des tests glissés (pur)
  lib/undoChange.ts     « Annuler » une modification sans perdre celles faites depuis (pur)
  lib/endpoints.ts      Endpoints d'un contrat dans sa page : lignes, groupes, filtre, marques (pur)
  lib/home.ts           Accueil d'un projet : lignes à corriger et récentes, raisons, avancement (pur)
  lib/workspaceColors.ts Couleurs d'un workspace dans un menu (pur)
  stores/               catalog (instantané), navigation (onglet, vue, titre), toasts (notifications),
                        windows (fenêtres, zones, onglets de contenu), workbench (par projet :
                        arborescence, environnements, run, statuts ; par onglet : brouillon,
                        réponse), editorView (onglets ouverts de l'envoi et de la réponse),
                        contracts (contrats par projet, contrats ouverts), steps (catalogue des
                        étapes, reconnaissance, essai), interface (apparence, raccourcis),
                        history (historique des envois), search (recherche Ctrl+K), sync
                        (synchronisation Git), flows (schémas, Avant / Après, propriétés),
                        datasets (jeux de données), templates (templates, « Plus »), runs
                        (côté droit et export de l'onglet du run), mocks (mocks déclarés, en
                        cours, journaux), recette (produits et versions, ce qui s'applique), requirements (exigences),
                        campaigns (validations, campagnes, plans de test), manual (étapes manuelles
                        en attente), anomalies (anomalies, création, rejeu), recetteTargets (ce
                        qui refuserait les tests glissés vers la recette)
  composables/          Actions partagées : projets (useProjectActions), onglets (useTabActions),
                        brouillons avant fermeture ou sortie (useDrafts), ligne prête d'un tableau
                        (useReadyRow), barre latérale affichée (useSidebarVisible), élément montré
                        par une page en liste et détail (useShownItem ; pour un test, useShownStep ;
                        pour la recette, useShownId, useShownRow), sa fiche (useShownSheet) et le
                        clavier de sa liste (useRowKeys), propositions d'un champ (useSuggestions),
                        valeur déposée dans un test (useValueDrop), dépôts : fichier sur la fenêtre
                        (useFileDrop), test sur la recette (useRecetteDrop) ou dans un autre test
                        (useStepDrop), marque du survol (useDragMark), ce qui s'ouvre au survol
                        (useSpringOpen) ; « Ajouter à une campagne ▸ » (useAddToCampaign), essai sans
                        projet (useTrialSend), fil d'une page (usePageCrumbs), étiquettes d'un dossier
                        (useFolderTags), largeur d'une zone (useNarrow), ce qui s'ouvre sous un champ
                        (usePlacement)
  components/ui/        Composants de base : barre d'une page (PageBar, BarFact, StateTag), onglets
                        (TabRow), boutons (BaseButton, IconButton) et menus (BaseMenu, MoreMenu,
                        MenuButton, SplitButton), choix (SegmentedControl, ChoiceGroup, ChoiceList),
                        liste (ItemRow) et son filtre (ListFilter, FilterChip), nom connu ou nouveau
                        (SuggestInput), étiquettes à choisir (TagsField),
                        aide (HelpButton), dialogue, notification, faits nom et valeur (FactsList),
                        en-tête et icônes des sections (SectionHeading, SectionIcon), cadre de ce qui
                        reçoit un dépôt (DropFrame)
  components/layout/    Coquille : sélecteur de workspace (WorkspaceSwitcher), barre latérale (un
                        SidebarProject par projet), zone principale, cadre d'un fichier glissé
                        (FileDropLayer)
  components/zones/     Zones : arbre, onglets, séparations (SplitHandle), requête et sa réponse
                        (RequestPane), onglet d'une requête, d'un test (TestTab), réponse dans
                        l'onglet ou dans sa fenêtre (ResultSide, ResultTab)
  components/windows/   Fenêtres détachées : contenu, barre latérale
  components/contracts/ Contrats : section de la barre latérale, dialogue d'ajout ; page d'un contrat
                        (ContractTab) : barre (ContractBar), endpoints (EndpointList), opération sans
                        requête (OperationPanel), source (ContractSource), version d'avant
                        (ContractChanges)
  components/projects/  Vues des projets : premier lancement, cartes ; accueil d'un projet
                        (ProjectHome) : barre (HomeBar), champ à coller (PasteField), listes
                        (HomeList), départs d'un projet vide (HomeStarts)
  components/home/      « Essayer une étape » (TryStep) et formulaire déclaratif d'une nature
  components/steps/     Catalogue des étapes, pastille de nature (couleur de sa famille)
  components/flow/      Page d'un test : barre (TestBar), étapes en liste (StepList) ou en schéma
                        (FlowDiagram), « + Étape ▾ » (StepAdd, StepPicker), étape qui n'est pas une
                        requête (StepPanel), enchaînement (StepLinks)
  components/templates/ Section Templates, « Plus », template, utilisation, création
  components/mocks/     Section Mocks, « Nouveau mock », onglet du mock, journal, barre d'état
  components/campaigns/ Campagnes (V7 C1) : section, « Nouvelle campagne » (NewCampaignDialog),
                        validation, plan de test ; page d'une campagne (CampaignTab) : tests
                        (CampaignTests), test choisi (CampaignTestPane, TestDetail), exécutions
                        (CampaignRuns), tests joués (CampaignPlayed), compte rendu
  components/manual/    Étapes manuelles (V7 D1) : carte de réponse, fenêtre, barre d'état
  components/anomalies/ Anomalies (V7 E1) : section, liste (AnomaliesTab, AnomalyList), anomalie
                        (AnomalyTab, AnomalySheet, AnomalyFollowUp), fenêtres
  components/recette/   Recette (V7) : section « Produits et versions », onglet d'un produit ou
                        d'une version, « Nouvelle version » ; section « Exigences », référentiel
                        (RequirementsTab, RequirementList), fiche (RequirementTab) et formulaire
                        (RequirementEntry) d'une exigence, ses fenêtres
  components/workspaces/ Vues des workspaces
  components/workbench/ Arborescence, éditeur, réponse, environnements, run, statuts (StatusMark,
                        StatusCount)
  types/ipc.ts          Types IPC documentés à la main
tests/                  Tests Vitest (happy-dom, mockIPC, faux cœur fakeCore.ts), dont contrastes
                        ; apercu/ : l'application sur le faux cœur dans un navigateur ; ipc/ :
                        miroir des types généré par le cœur (ts_mirror.rs) ; perf/ : banc de
                        l'interface (scripts/perf-interface.mjs)
e2e/                    Tests e2e sur l'application réelle (tauri-driver, WebdriverIO)
src-tauri/              Application Tauri (espace de travail Cargo : l'application et core/)
  tauri.conf.json       Fenêtre, CSP, bundles (NSIS currentUser, AppImage)
  capabilities/         Permissions de la WebView
  src/lib.rs            Builder Tauri, plugins dialog et updater, état, enregistrement des
                        commandes ; reprend les modules du cœur sous leur nom (crate::tree…)
  src/windows.rs        windows.json, fenêtres natives, focus, fermetures, événements arnod://
  src/watch/app.rs      Surveillance des projets branchée aux fenêtres (le reste dans core/)
  src/interface.rs      Préférences d'interface du poste : apparence, raccourcis (interface.json)
  src/quit.rs           Sortie d'Arnod : réponses des fenêtres à arnod://quitter (pur)
  src/instance.rs       Instance unique : verrou arnod.lock du dossier de données
  src/updates.rs        Mises à jour : version du canal, manifeste latest.json, état de
                        l'installation (pur)
  src/menu.rs           Menu natif (Fichier > Quitter, Fenêtre > Dispositions, détacher, rattacher)
  src/commands/         Commandes, un fichier par domaine
  src/ts_mirror.rs      Miroir des types IPC (tests), sur les types de l'application et du cœur
  tests/                Tests d'intégration (application Tauri simulée : mises à jour)
  steps/rest.json       Définition de la nature REST, embarquée par le cœur
  steps/index.json      Index embarqué du catalogue des étapes (V6)
  steps/wasm/           Modules des natures (crates no_std : abi/, sql/, kafka/, grpc/) et leurs .wasm embarqués
  core/                 Cœur sans Tauri (crate arnod-core, V2 lot C) : application et ligne de
                        commande s'en servent
    src/error.rs        CommandError, erreur commune des commandes
    src/catalog/        Règles des projets et workspaces (pur : ni Tauri, ni disque)
    src/storage.rs      Lecture / écriture atomique d'arnod.json
    src/state.rs        AppState : catalogue + stockage + annulation (app.manage)
    src/request/        Requête : modèle, fichier, résolution des variables, vérifications,
                        héritage des dossiers (inherit.rs), réponse attendue (example.rs)
    src/tree/           Arborescence d'un projet sur disque (dossiers, requêtes, corbeille), copier
                        et déplacer (transfer.rs), annulation (undo.rs), test d'après une saisie
                        collée (paste.rs)
    src/environment.rs  Environnements d'un projet (fichiers, chaîne, protection)
    src/local.rs        Données locales d'un projet (hors dépôt : local.json)
    src/secrets.rs      Coffre des secrets (trait SecretStore, keyring du système)
    src/http.rs         Envoi HTTP (reqwest), délai, annulation, troncature à 5 Mo
    src/workbench.rs    Établi : envoi, variables, environnements actifs, runs (numéro, groupes,
                        révision, Spawner), statuts, notificateur des événements
    src/results.rs      Derniers résultats des envois, partagés entre fenêtres (pur)
    src/statuses.rs     Statut de la dernière exécution de chaque requête, résultat de chaque test
                        (statuses.json)
    src/history.rs      Historique des envois de chaque requête (projects/<id>/history/)
    src/search/         Recherche Ctrl+K : par nom, par adresse, groupes (pur)
    src/layout/         Zones, onglets et fenêtres (pur : ni Tauri, ni disque)
    src/contract/       Contrats OpenAPI : lecture, exemples, requêtes créées, conformité ;
                        file.rs range les contrats dans contracts/ du projet ; deduce.rs déduit
                        un contrat des essais
    src/steps/          Catalogue des étapes (pur) : définitions (REST dans ../steps/rest.json),
                        validation, reconnaissance, valeurs du formulaire, requête HTTP d'un essai ;
                        index.rs : index signé du catalogue (V6), cache, épinglage ; run.rs :
                        modules embarqués, essai d'une nature du catalogue
    src/wasm.rs         Moteur WebAssembly (wasmi) : carburant, mémoire, réseau filtré (V6)
    src/text.rs         Accord d'un nom avec son nombre dans les textes du cœur (pur)
    src/ui/             Étape IHM (V6) : navigateur du poste piloté par DevTools, actions, captures
    src/trial.rs        Essai sans projet : contrat déduit et « Essai N » dans « Non classés »
    src/opencollection/ Format OpenCollection 1.0.0 : schéma embarqué, YAML, requêtes, racine
                        (opencollection.yml, extensions.arnod), conversion de l'ancien format
    src/manifest.rs     Dossier d'un projet et sa racine opencollection.yml
    src/watch/          Fichiers modifiés hors d'Arnod : registre, surveillant, conflits
    src/report/         Rapports d'un run : JUnit, Allure, HTML (pur)
    src/flow/           Schéma d'un test et Avant / Après (V4) : modèle, réconciliation, contrôle,
                        moteur (engine.rs), stockage dans extensions.arnod (store.rs), édition
    src/script/         Scripts JavaScript (QuickJS, rquickjs) : étape script, scripts Bruno
    src/dataset/        Jeux de données : CSV lu et écrit à la main, cas d'un envoi
    src/template/       Templates : création, paramètres, utilisations, contenu à jouer
    src/sync/           Synchronisation Git (feature sync) : dépôt (git.rs), transport HTTP sur le
                        réseau du poste, forges, fusion, descriptions en clair, sync.json
    src/command/        Commande `arnod run` d'un test ou d'un dossier, citée pour le terminal (pur)
    src/recette/        Recette (V7) : produits et versions (products.rs, pur), version métier
                        d'un test (versions.rs), recette/produits.yml (store.rs) ; exigences
                        (requirements.rs, pur), fichiers (req_files.rs), vue et liens (req_view.rs) ;
                        campagnes (campaigns.rs, pur ; camp_files.rs), créées d'un coup
                        (new_campaign.rs), tests ajoutés d'un coup (selection.rs), ce qui refuse un
                        dépôt (drop_targets.rs), pourquoi un test échoue (failures.rs) ; anomalies
                        (anomalies.rs, pur ; ano_files.rs)
    src/mock/           Mocks (V5 lot D) : déclaration, simulation (respond.rs, pur), serveur HTTP
                        local (server.rs), registre des mocks en cours et journaux
    src/network/, input/, curl/, bruno/, import.rs, import/ (fichiers déposés), response/,
                        startup.rs : voir leurs sections
  cli/                  Ligne de commande (crate arnod-cli, binaire arnod-cli livré sous le nom
                        arnod) : arguments, cible, sortie, run en lecture seule ; tests/ de bout
                        en bout contre un serveur local
  windows/              Crochets de l'installeur NSIS (bin dans le PATH de l'utilisateur)
  tauri.cli.conf.json   Configuration ajoutée au build Windows de la CI : bin\arnod.exe, crochets
docs/                   Plans, modèle de plan, maquettes, captures du README, schéma
                        OpenCollection 1.0.0 (docs/opencollection/), design system
                        (docs/design-system/)
scripts/                Mesure de taille, versions (concordance, version à publier, écriture),
                        tests de fumée (CI), manifeste des mises à jour (updater-manifest.mjs),
                        état de la maquette (check-maquette.mjs, maquette-sync.py,
                        maquette-couleurs.py),
                        design system (design-system.mjs), aperçu Playwright (apercu.mjs),
                        modules des natures (steps-wasm.mjs)
.claude/skills/impeccable/ Skill de design Impeccable (npx impeccable install) ; .impeccable/ :
                        exceptions de son détecteur
PRODUCT.md, DESIGN.md   Contexte produit (à la main) ; design system au format DESIGN.md (généré)
.github/                Modèles d'issue et de pull request, Dependabot
  workflows/            CI de build Windows et Linux, contrôle des titres de pull request
```

## Commandes

```sh
npm ci                      # dépendances frontend (Node 22.23.4+, 24.22.1+ ou 26.12.1+)
npm run tauri dev           # application en développement (Vite sur le port 1420)
npm run tauri build         # build release : NSIS sous Windows, AppImage sous Linux
cd src-tauri && cargo run -p arnod-cli -- run "Clients" --projet <dossier>  # arnod run (lot D)

npm run check               # avant chaque commit : tout ce que vérifie la CI hors build
npm test                    # Vitest
npm run build:e2e           # binaire debug pour les tests e2e (Linux)
xvfb-run -a -s "-screen 0 1280x1024x24 -noreset" npm run test:e2e # e2e sur l'application réelle (voir e2e/README.md)
node scripts/apercu.mjs requete --maquette 5.1-b  # aperçu Playwright sur le faux cœur, comparé à la maquette
npm run design:detect       # détecteur Impeccable sur les sources (aussi dans npm run check et la CI)
node scripts/impeccable-apercu.mjs [scénario…] [--sombre]  # détecteur sur l'aperçu rendu (hors CI)
npm run lint                # ESLint
npm run typecheck           # vue-tsc
npm run format              # Prettier (écriture) ; format:check pour vérifier

cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Linux : installer d'abord les dépendances système
(`libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev librsvg2-dev`).

## Conventions

- TypeScript strict (`strict`, `noUncheckedIndexedAccess`), pas de `any`.
- Interface : réutiliser les composants de `src/components/ui/` ; lequel employer est dit par la
  section « Barre d'une page et contrôles communs » et par `docs/design-system/README.md`.
  `BaseDialog` s'appuie sur `<dialog>` natif, `BaseMenu` est accessible au clavier. Navigation par le
  store `navigation` (pas de routeur) ; notifications par le store `toasts`. Chaque composant
  interactif est testé au clavier.
- Échelles (`docs/plan-qualite-interface.md`, R1 à R8) : tailles de texte, rayons et hauteurs de
  contrôle viennent des variables `--text-*`, `--radius-*` et `--control-*` de `src/styles.css`,
  jamais d'une valeur écrite dans un composant. Texte à 13 px par défaut, graisses 400 et 600, un
  seul bouton plein par vue (`BaseButton` `primary`). Une liste déroulante ou une case à cocher garde
  l'habillage de `styles.css` ; un composant qui change le fond d'une liste écrit `background-color`,
  pas `background`. `tests/design-system.spec.ts` refuse tout écart ; un écart voulu se déclare dans
  ses `EXCEPTIONS`, avec sa raison.
- Champ de texte : bord, rayon, hauteur et police viennent de `styles.css`, sans classe ; un
  composant n'écrit que ce qui diffère (largeur, chasse fixe, `min-height: var(--control-sm)`).
  `field--quiet` : champ d'une ligne qu'on lit, son cadre paraît au survol ; `field-group` et
  `field--bare` : champ accolé à un autre contrôle, dans un seul cadre.
  Une fenêtre (`BaseDialog`) s'ouvre une fois son contenu affiché, le curseur dans son premier
  champ, ou dans celui marqué `autofocus` (vérifiés par `tests/formes.spec.ts` et
  `tests/ui/components.spec.ts`).
- En-têtes (section, groupe d'un menu, colonne, bloc : classe `caption`) : `--text-small`, 600,
  `--color-muted`, police système, écrits comme une phrase ; jamais `text-transform: uppercase`
  (vérifié par `tests/formes.spec.ts`). Un libellé de champ a la même taille et la même couleur, en
  400 : `<label for>` et `<legend>` l'ont sans classe, un autre élément prend `field-label`.
- Menus et listes de choix : `background: var(--popover-bg, var(--color-surface))` et
  `backdrop-filter: var(--popover-filter, none)`, deux variables que `styles.css` ne définit que
  si le système accepte la transparence. Sur un menu qui contient un élément en `position: fixed`
  (sous-menu), le filtre va sur son `::before`. Jamais de flou sur un contenu.
- Logo : `src-tauri/icons/icon.svg` ; les autres icônes en sont tirées par `npx tauri icon`.
- ESLint (`vueTsConfigs.strictTypeChecked`) et Prettier sans erreur. Imports de types
  avec `import type`. Alias `@/` pour `src/`.
- Rust : `cargo fmt` et `cargo clippy -D warnings` sans avertissement. Pas de `unwrap()`
  hors tests ; erreurs de commande renvoyées en `Result<T, CommandError>`.
- Commentaires, messages et textes d'interface en français. Un nombre s'accorde avec ce qu'il compte,
  au singulier jusqu'à 1 : `countLabel` (`src/lib/format.ts`), `text::count` dans le cœur ;
  `tests/formes.spec.ts` refuse « {{ n }} tests » dans un gabarit.
- Commits en [Conventional Commits](https://www.conventionalcommits.org/fr/) :
  `feat:`, `fix:`, `chore:`, `docs:`, `test:`, `ci:`, `refactor:`... Le titre d'une pull request
  suit la même forme (vérifié par `.github/workflows/pr-title.yml`) et sa description reprend les
  sections de `.github/pull_request_template.md`.
- Chaque tâche est relue avant commit ; `npm run check` passe avant chaque commit.
- Chaque fusion dans `main` publie une version (README, « Publier une version ») : la CI prend la
  version des fichiers si son tag `vX.Y.Z` n'existe pas, sinon la suivante qu'elle commite sur
  `main` (`scripts/release-version.mjs`), pose le tag et crée la release. Jamais de release créée
  à la main. Une version mineure ou majeure se choisit avant, par `scripts/set-version.mjs` ;
  `scripts/check-version.mjs` garde les dix sources de version concordantes (dont le cœur et la
  ligne de commande, `src-tauri/core/` et `src-tauri/cli/`, lues par `scripts/versions.mjs`).
- Tests : règles dans `cargo test` (vrais dossiers temporaires pour le stockage), parcours
  d'interface dans Vitest avec le faux cœur `tests/fakeCore.ts`, parcours complets sur
  l'application réelle dans `e2e/` (à étendre à chaque nouvelle fonctionnalité visible).

## Contraintes à ne pas casser

- Installation **sans droits administrateur** : `bundle.windows.nsis.installMode` reste
  `currentUser`. Ne jamais passer à `perMachine` ou `both`.
- `webviewInstallMode` vaut `downloadBootstrapper`. Pour un poste hors ligne, passer à
  `embedBootstrapper` (+1,8 Mo).
- Installeur Windows < 15 Mo (vérifié par la CI, `scripts/bundle-size.mjs`).
- CSP stricte dans `tauri.conf.json` : pas de ressource distante, pas de `unsafe-eval`.
- Pas de nouveau plugin Tauri ni de nouvelle permission sans besoin explicite. Ajouts validés :
  `tauri-plugin-dialog` et `tauri-plugin-updater` (lot L, sans ses options par défaut sauf
  `rustls-tls`), appelés uniquement depuis Rust (ni paquet npm, ni permission WebView : les
  commandes du plugin ne sont pas appelables par l'interface). `reqwest`, `keyring`, `trash` et
  `tokio` sont des crates Rust, sans permission WebView.
- Thème clair/sombre suivant le système via les variables de `src/styles.css` (palette des
  maquettes, accent orange) : utiliser `var(--color-*)`, jamais de couleur codée en dur dans
  les composants. Tout nouveau jeton est défini pour les deux thèmes, en `#rrggbb`, et reçoit sa
  note d'usage dans `scripts/design-system.mjs` ; `tests/theme.spec.ts` vérifie les contrastes.
- Police système uniquement : la CSP interdit les polices distantes des maquettes.
- Hors périmètre actuel : signature de code. Les étapes IHM sont livrées (V6 lot C1). Les mocks sont livrés (V5 lot D). Les requêtes HTTP
  sont livrées (premier usage), les contrats OpenAPI aussi, SOAP et WSDL depuis la V5 ; les secrets vont dans le
  coffre du système, jamais dans le projet. Un script (V4) ne s'exécute que dans QuickJS
  (`script/`), sans disque ni réseau : jamais par `eval` dans la WebView.
- Un test Rust qui construit une application Tauri, même simulée (`tauri::test`), vit dans
  `src-tauri/tests/` (test d'intégration). Sous Windows, `tauri-build` (2.8 et plus) lie le
  manifeste Common Controls v6 à toutes les cibles : n'en ajoutez pas un second dans `build.rs`
  (ressource MANIFEST en double, LNK1123).
- Une tâche de fond lancée depuis une commande passe par `tauri::async_runtime::spawn` : une
  commande synchrone ne s'exécute pas dans un contexte tokio (`tokio::spawn` y panique).
- Une annulation (envoi, run) passe par `http::Cancel`, qui la mémorise : un `Notify` seul ne
  réveille que les envois déjà en attente et laisse partir celui qui commence juste après.
- Le cœur ne garde en mémoire que les `MAX_FINISHED_RUNS` derniers runs terminés ; relancer les
  échecs d'un run oublié repart du dernier run du projet, gardé sur disque.
- L'avancement d'un run arrive par `arnod://run` (révision croissante), jamais par interrogation :
  le store n'applique pas une révision plus ancienne que celle qu'il montre.
- Côté interface, l'état « modifié » d'une requête se lit par `workbench.isDirty` (brouillon
  sérialisé une fois par modification) : ne pas sérialiser un brouillon dans un composant. Un nœud de
  l'arborescence se retrouve par `findRequest` (index par chemin), sans la parcourir : une lettre tapée
  ne redessine ni la barre des onglets ni l'arbre (`tests/zones/frappe.spec.ts`).

## Run et statuts

Référence : `docs/plan-fin-premier-usage.md` (cas RU1 à RU6, ST1 à ST4, VT1 à VT4, règles R1 à
R8), maquettes `docs/maquettes/1e-requete-assertions-reponse.png` et `1f-run.png`.

- Le cœur calcule tout le run : numéro par projet, concurrence, fin, révision et résultat par
  dossier (`run_groups`, premier segment sous le dossier exécuté). `RunPanel.vue` ne fait que
  filtrer (Échecs, Tous, Lents) et compter.
- `Workbench` prévient un `Notifier` (trait, branché par `lib.rs` sur `windows::EventNotifier`,
  remplacé par un enregistreur dans les tests) de chaque changement de run et de statuts, et de
  chaque requête jouée par un run (`request_played`, E9) : elle devient le dernier résultat de sa
  requête (`ResultBook::played`, diffusé par `arnod://resultat`), que le côté droit du run (5.2-f,
  store `runs`) et l'éditeur relisent sans renvoyer.
- Barre du run (5.2-f) : « N en échec sur M », l'environnement du run écrit sans pastille,
  « Relancer les échecs » ; sous « ⋯ », « Copier la commande » (environnement du run) et « Exporter »
  (`run_export` : JUnit, Allure ou HTML de `core/src/report/`, sélecteur natif appelé depuis Rust).
  Échecs, Tous et Lents sont un choix segmenté. Lancé depuis la page d'un test
  (`runFolder(…, stay)`) ou d'un contrat (`runContract(…, stay)`), le run reste dans cette page :
  marques et un lien vers le run.
- Statut d'une requête : dernière exécution, envoi seul ou ligne de run, réussie ou en échec
  (erreur comprise, annulation ignorée) et son code HTTP (`httpStatus`, absent sans réponse), gardé
  dans `projects/<id>/statuses.json` (poste, jamais le projet) et diffusé par `arnod://statuts`. Il
  suit renommages, déplacements et suppressions. Barre latérale : `StatusMark` (✓ / ✕, jamais la couleur seule) et `StatusCount`
  (« réussies / exécutées », sinon le nombre de requêtes).
- Résultat d'un test (`docs/plan-accueil-du-projet.md`, R1) : celui de sa dernière exécution, quelle
  que soit la nature de l'étape en échec. Le cœur seul le dit : `StatusBook::published` ajoute aux
  statuts des requêtes celui de chaque test, sous le chemin de son dossier, avec l'étape et la raison
  (`RequestStatus.failure`) quand ce n'est pas une requête. La barre latérale, la vue d'un dossier, la
  page du test, l'accueil et la couverture des exigences lisent ce résultat ; aucun ne le recompte.
- Un statut s'écrit et se diffuse sous le même verrou (`Workbench::with_statuses`) : deux requêtes
  qui finissent ensemble arrivent dans l'ordre à l'interface.
- Une vérification ignorée (`AssertionResult.ignored`) ne vaut que pour le résultat affiché
  (`result_ignore_check`, `run_ignore_check`) ; elle reste dans la requête. « Retirer la
  vérification » la retire du brouillon (enregistrement automatique). La conformité au contrat
  s'ignore mais ne se retire pas.
- Origine d'une vérification : de session, jamais écrite ; relue d'un fichier, elle est
  « manuelle », sauf la durée par défaut, reconnue « par défaut ».

## Maquette et état des écrans

Référence : `docs/plan-suivi-maquette.md` (règles R1 à R9).

- La maquette (Claude Design) range ses pages par code (0 Cadre, 1 Espace de travail, 2 Démarrer,
  3 Services, 4 Tests, 5 Exécution, 6 Recette, 7 Équipe) ; un écran a un repère `3.2-a2` (page,
  lettre). Plans, commits et pull requests citent les écrans par repère.
- `docs/maquette-etat.yml` tient l'état de chaque écran (livré, en partie, à faire…), sa pull
  request ou son plan, ses captures e2e et ses écarts avec le code (`aligner` : maquette, code ou
  à décider ; une liste quand un écran diffère sur plusieurs points). Une pull request qui livre, modifie ou écarte un écran le met à jour ;
  `scripts/check-maquette.mjs` le vérifie (`npm run check`, CI).
- La feuille de route (0.1-a) est générée depuis la section `feuille_de_route` de
  `maquette-etat.yml` : chaque fonction cite ses pages ou écrans et son état s'en déduit (page :
  écrans de la même version). Une fonction nouvelle ou réécrite se change là, jamais dans la
  maquette ; seule une fonction sans écran donne son état.
- Une capture citée existe dans `e2e/arnod.e2e.ts` (`screenshot(browser, "…")`) : un écran livré
  visible gagne une capture e2e. La maquette est régénérée depuis le fichier après fusion
  (`scripts/maquette-sync.py`, toutes les pages ou celles dont on donne le code).
- Design system « Arnod » (`docs/design-system/`, publié sur claude.ai) : référence des couleurs,
  typographie, espacements, hauteurs, rayons et composants pour la maquette et le code. Les
  couleurs et les échelles (texte, rayons, hauteurs) sont lues dans `src/styles.css`.
  `scripts/maquette-couleurs.py` aligne le bouton principal et les teintes proches des écrans.
  `scripts/design-system.mjs` en génère les jetons, les styles des composants et les icônes
  depuis le code ; `npm run check` échoue s'il n'est pas à jour. README, guides et aperçus des
  composants s'écrivent à la main. La page 0.5 de la maquette est générée depuis ce dossier.

## Projets et workspaces

Référence : `docs/plan-projets-workspaces.md` (cas d'usage P1 à P12 et W1 à W11, règles R1 à
R11), révisé par `docs/plan-workspaces-onglets.md` (cas O1 à O12, règles R3, R4, R7, R8, R11 et
R12) puis par `docs/plan-selecteur-workspace.md` (cas S1 à S9, I1, I2). Cocher une tâche dans le
plan quand elle est livrée.

- « Tous les projets » est le référentiel, proposé en tête du sélecteur de workspace ; ce n'est pas
  un workspace. Il n'y a plus de workspace par défaut : un projet est dans zéro, un ou plusieurs
  workspaces. Le sélecteur suit l'ordre de création ; `lastWorkspaceId` vaut `null` pour
  « Tous les projets ».
- Sélecteur (`WorkspaceSwitcher.vue`) : en tête de la colonne de la barre latérale, à la hauteur de
  `.zone__bar` ; sans barre latérale (gestion, catalogue, barre détachée), dans une rangée en haut.
  « Tous les projets » garde la barre latérale (S9) : on en sort en ouvrant un projet ou par le
  sélecteur. Pied de la barre latérale : « + Projet ▾ » (Nouveau projet…, Ouvrir un dossier…,
  Importer…, et dans un workspace « Ajouter un projet existant… »). Plus de rangée d'onglets de
  workspaces. Son menu (`role="menu"`, `menuitemradio`) porte
  la création, les actions d'un workspace (« ⋯ », clic droit, Maj+F10 : renommer F2, couleur,
  gérer, supprimer Suppr) et le dépôt d'un projet glissé ; Ctrl+0…9 et Ctrl+Maj+W partout (code de
  la touche, pour l'AZERTY). Tests : aides `tests/switcher.ts`.
- Sections d'un projet dans la barre latérale : `SectionHeading` (icône `SectionIcon`, nom, nombre,
  « + »). Les icônes des sections à venir sont déjà dans `components/ui/sectionIcons.ts`.
- Les règles vivent dans `src-tauri/core/src/catalog/`, module pur sans dépendance à Tauri ni au
  disque, testé règle par règle (`catalog/tests.rs`). L'interface affiche l'état et ne fait que
  des filtres et comptages d'affichage.
- Une commande qui modifie le catalogue passe par `AppState::mutate` (ou `mutate_undoable`) :
  copie, règle, écriture sur disque, remplacement. Elle renvoie l'instantané complet
  (`CatalogSnapshot`) ; le store remplace son état. Les actions annulables renvoient aussi un
  jeton pour `undo`. Les types de réponse sont dans `catalog/snapshot.rs`.
- État de l'application : `arnod.json` (format 2) dans `app_local_data_dir()`, écrit de façon
  atomique (fichier temporaire puis renommage). Un format 1 est migré à la lecture (R12). Un
  fichier illisible ou écrit par une version plus récente n'est jamais écrasé.
- Glisser-déposer HTML : `dragDropEnabled: false` sur la fenêtre (sinon WebView2 l'intercepte
  sous Windows). Toute action glissée a son équivalent au clavier (« Ajouter à… »).
- Un projet est un dossier contenant `opencollection.yml` (voir « Format OpenCollection »).
  Arnod n'initialise pas Git.
- Noms de projet et de workspace uniques, sans tenir compte de la casse. « Changer » choisit
  l'emplacement parent : le projet est créé dans `<emplacement>/<nom>`.
- Pas de confirmation quand rien n'est perdu : une notification avec « Annuler ».

## Fenêtres et zones

Référence : `docs/plan-fenetres-zones.md` (cas F1 à F14, règles Z1 à Z8).

- La disposition vit dans le cœur : `src-tauri/core/src/layout/` (pur, testé dans `layout/tests.rs`)
  tient les onglets, les zones, l'arbre des séparations et les fenêtres ; `windows.rs` l'enregistre
  dans `windows.json` (même dossier qu'`arnod.json`, écriture atomique) et crée ou ferme les
  fenêtres natives. Chaque commande `layout_*` ou `window_*` renvoie l'état de toutes les fenêtres
  et le diffuse par `arnod://fenetres` ; le store `windows` le remplace. Seul l'agrandissement d'une
  zone (⤢) reste local à la fenêtre.
- Fenêtres : `main` (principale) et `fenetre-<8 hex>` (contenu ou barre latérale détachée). La
  capacité `default` couvre `["main", "fenetre-*"]`, sans permission ajoutée. Les fenêtres sont
  créées par Rust, hors du fil de la commande (interblocage WebView2 sous Windows).
- Interconnexion : toute modification du catalogue émet `arnod://catalogue` ; l'arborescence, une
  requête enregistrée ou les environnements émettent `arnod://projet` (avec la fenêtre d'origine,
  qui l'ignore). Une nouvelle commande qui modifie un projet émet ce même événement.
- Fermer une fenêtre détachée la rattache (Z6) : le cœur émet `arnod://fermer`, la fenêtre
  enregistre ses requêtes puis appelle `window_reattach`. Fermer la principale quitte (Z7).
- Toute séparation passe par `SplitHandle` (motif WAI-ARIA « window splitter », minimums en pixels) ;
  toute action glissée (onglet, zone) a son équivalent au clavier ou dans le menu de l'onglet.
- Réponse détachable (`docs/plan-resultat-detachable.md`, D1 à D7, R1 à R7) : le contenu `result`
  (un seul dans l'application) montre la réponse de la **requête active**, calculée par le cœur
  (`Windows::active_request` : ordre du focus, zones) et diffusée par `arnod://requete-active`. Le
  bouton qui l'ouvre dans sa fenêtre reste visible au bout de la barre de la réponse, jamais sous
  « ⋯ ». Sa fenêtre ne reçoit pas la sélection et ne montre que ce qui a été reçu ; tant qu'il
  existe, l'onglet d'une requête ne montre que l'envoi, qui garde les assertions et les variables ;
  le rattacher le ferme. Le cœur garde le dernier envoi de chaque requête
  (`results.rs`, 50 au plus) et le diffuse par `arnod://resultat` ; un run démarré est diffusé par
  `arnod://run`. Une fenêtre ignore l'écho de ses propres événements (`origin`).

## Contrats de services

Référence : `docs/plan-contrats-services.md` (cas C1 à C12, règles R1 à R12).

- Un contrat est un fichier OpenAPI 3.0 ou 3.1, ou Swagger 2.0 (YAML ou JSON), rangé tel quel dans
  `contracts/` à la racine du projet. Ce dossier est réservé comme `environments/` : absent de
  l'arborescence, refusé comme nom de dossier racine. Un texte qui n'est pas un contrat lisible
  n'est jamais écrit.
- Les règles vivent dans `src-tauri/core/src/contract/` : `parse`, `sample`, `generate` et
  `conformance` sont purs, `file` touche au disque ; tests règle par règle dans
  `contract/tests.rs`. Pas de dépendance ajoutée : la validation couvre un sous-ensemble de JSON
  Schema (pas `pattern` ni `format`).
- Une requête créée depuis une opération est liée au contrat par l'étiquette
  `contract:<fichier>#<opération>` ; l'établi vérifie toute requête liée contre le contrat (résultat
  `contrat`), sans vérification écrite. Une opération ne crée qu'une requête ; `baseUrl` vide
  prend l'adresse du premier serveur du contrat.
- Les commandes `contract_*` qui modifient émettent `arnod://projet` en portée `contracts` (et
  `tree` pour les requêtes créées) ; supprimer un contrat ferme ses onglets dans toutes les
  fenêtres.
- Barre latérale (`docs/plan-requetes-dans-contrats.md`, RC1 à RC9, R1 à R7) : une requête liée est
  montrée **sous son contrat** (ressource = premier segment du chemin, puis opération, puis
  requêtes ; la première est l'endpoint), jamais dans le référentiel de tests ; « Hors contrat »
  pour une opération absente ou un contrat illisible. Le cœur calcule tout : `ContractSummary`
  (`resources`, `unplaced`) et `TreeView.tests` (`tree::tests_view`). Sur disque, rien ne change
  (`<contrat>/<tag>/`). Côté interface, relire l'arborescence relit les contrats du projet (et
  inversement, `contracts.sync`) ; l'état déplié est en mémoire (store `contracts`).
- Page d'un contrat : section « Page d'un contrat ». ▶ sur sa ligne de la barre latérale ouvre
  l'onglet du run ; sans environnement actif, une notification refuse l'exécution. Dans cet onglet,
  la conformité de la ligne choisie s'écrit une fois, à droite, avec « Voir l'opération », qui ouvre
  la page du contrat sur cet endpoint.

## Format OpenCollection

Référence : `docs/plan-opencollection.md` (cas S1 à S8, règles R1 à R8). Schéma officiel 1.0.0
conservé dans `docs/opencollection/` et embarqué dans le cœur.

- Strict : tout fichier écrit (racine, requête, `folder.yml`, environnement) est validé contre le
  schéma avant écriture ; un contenu non conforme n'est jamais écrit, un fichier lu non conforme
  est listé illisible et jamais réécrit. Aucun champ inventé.
- Ce qui est propre à Arnod va seulement dans `extensions.arnod` de `opencollection.yml`
  (identifiant, ordre et protection des environnements) et dans les étiquettes `info.tags` d'une
  requête (lien au contrat). Identifiants et origines des vérifications ne sont pas écrits.
- `src-tauri/core/src/opencollection/` fait la correspondance avec le modèle de l'interface
  (`request/model.rs`, qui n'est plus écrit tel quel). Enregistrer fusionne les champs gérés dans
  le fichier existant : scripts, variables et actions (signalés par `preserved`), la partie
  `request` des exemples, les autres authentifications et corps sont conservés.
- Un projet au format précédent (`arnod.yml`) est converti une fois à l'ouverture
  (`opencollection::migrate`). Une version de spécification de majeure supérieure à 1 ou une
  collection regroupée (`bundled`) sont refusées sans écriture.

## Configuration d'un endpoint

Référence : `docs/plan-configuration-endpoint.md` (cas EP1 à EP10, règles R1 à R9), maquettes
`docs/maquettes/5a-endpoint.png` et `5b-endpoint-reponse-attendue.png`.

- Un endpoint est une requête du projet. Tout se modifie sur place et s'enregistre seul : le store
  `workbench` enregistre 600 ms après la dernière modification (`AUTOSAVE_MS`). La page ne le dit que
  lorsque quelque chose attend : « Non enregistré · Réessayer » sur un échec. Pas de bouton
  « Enregistrer » ni de « ✓ Enregistré ».
- Éditeur et réponse : section « Page d'une requête ». Réponses attendues : `ExpectedResponses.vue`,
  sous le « ⋯ » de la réponse ; un endpoint jamais envoyé qui en a s'ouvre sur elles.
- Tout s'écrit dans le fichier OpenCollection : `info.description`, `info.tags` (l'étiquette
  `contract:` n'est jamais montrée), descriptions des lignes, variantes de corps, `settings`
  (absent = hérité), `docs`, `examples` (la partie `request` d'un exemple est conservée).
- Héritage (`request/inherit.rs`) : `folder.yml` du dossier puis des parents, puis
  `opencollection.yml` (`request.auth`, `request.headers`, `request.settings.http`), puis les
  défauts. Calculé à la lecture (`RequestDoc.inherited`) et à l'envoi (`request_send` reçoit `path`).
- Paramètres de chemin : segments `:nom` ou `{nom}` de l'adresse ; le cœur les aligne sur
  l'adresse à l'enregistrement (`normalize_path_params`), `lib/url.ts` les liste pour l'affichage.

## Barre d'une page et contrôles communs

Référence : `docs/plan-meme-barre.md` (cas MB1 à MB17, règles R1 à R11, contenu de chaque barre au
§ 4.1) et `docs/design-system/README.md` (forme d'une page, quel contrôle employer).

- Toute page ouverte dans un onglet, le catalogue des étapes et « Gérer les workspaces » commencent
  par `PageBar` : fil (`usePageCrumbs` : le parent direct, le chemin entier en infobulle), titre,
  faits (`BarFact`, `StateTag`) ; à droite, dans cet ordre, ce qui attend d'être enregistré, actions en
  contour (`#actions`), « ? » (`#help`), « ⋯ » (`menu`), action principale (`#main`). Un titre
  modifiable est `editable` ; F2 le renomme si le « ⋯ » porte l'entrée « Renommer » (F2). L'accueil
  d'un projet, d'un workspace et « Tous les projets » gardent leur grand titre.
- Une seule action pleine par page, dans la barre ; en cours, « Arrêter » la remplace, en contour. Une
  barre sans action principale la laisse à l'élément choisi (« Envoyer » d'un contrat). « Supprimer »
  n'est jamais visible dans une page (sauf dans la barre d'une sélection) : dernière entrée du « ⋯ »,
  rouge, ce seul mot.
- `#facts`, `#actions` et `#main` reçoivent `{ reduced, narrow }` (barre de moins de 46 rem, de moins de
  34 rem) : une page y réduit ses faits et passe ses actions en contour sous « ⋯ ». Jamais de
  `container-type` sur un parent d'un `BaseMenu` (il décalerait ses sous-menus) : `useNarrow`.
- Sous la barre : `TabRow page` pour des onglets ; corps `page__body` (cartes `page__card`) ou
  `page__split` (liste `page__list`, détail `page__detail`, l'un sous l'autre avec
  `page__split--stacked`) ; message `page__notice` ou `page__error` ; les classes `page__…` sont dans
  `styles.css`.
- Choisir : `SegmentedControl` (deux à quatre réponses d'un mot ; `buttons` quand le choix agit
  aussitôt ; filtre d'une liste, avec `count`), `ChoiceGroup` (réponses à expliquer, `cards` pour des
  outils ou des thèmes), `ChoiceList` (longue liste à filtrer), `SuggestInput` (nom connu ou nouveau),
  case à cocher (en marche ou arrêté : il n'y a pas d'interrupteur). Un choix qui n'a qu'une réponse ne
  se pose pas. Une liste à plusieurs critères n'a qu'un « Filtrer ▾ » (`ListFilter`).
- Agir : `BaseButton`, `IconButton` (icône seule, 28 px), `MenuButton` (« Libellé ▾ »), `SplitButton`
  (action, puis « ▾ » pour ses variantes), `MoreMenu` (« ⋯ »). « ▾ » après un libellé annonce toujours
  un menu ; « ▸ » et « ▾ » devant un titre disent plié et déplié. Un nom qui ouvre un élément est un
  bouton de classe `link`.
- Aide : derrière un seul « ? » (`HelpButton`) par page, bloc ou étape ; une conséquence s'écrit sous le
  contrôle ou dans la notification, jamais seulement là. Pas de « ✓ Enregistré » : `SaveState` ne
  parle que d'un échec.
- Commandes de fenêtre : la barre d'onglets n'a que « ⤢ », à partir de deux zones ; « Diviser » et
  « Ouvrir dans une fenêtre » sont dans le menu de l'onglet, le menu « Fenêtre » et au clavier.
  `StatusBar` ne paraît que si un projet est partagé, qu'un mock tourne ou qu'une étape manuelle
  attend. Les nouveautés du catalogue se lisent dans le catalogue, la palette des étapes et la commande
  « Catalogue des étapes » de Ctrl+K.
- Ce qui s'ouvre sous un champ (aide, étiquettes, « Couvre ») se place par `usePlacement` : sous lui,
  dans la fenêtre, et il suit le défilement. Un texte coupé porte `v-title-if-cut`.
- La fenêtre ne défile jamais, seuls ses volets défilent : `#app` retient ce qui leur échappe (un texte
  masqué est en position absolue), et `screenshot` des e2e refuse une fenêtre qui défile.
- Lecteurs d'écran (`tests/lecteurs.spec.ts`, `tests/a11y.ts`) : le nom d'une commande contient son
  texte affiché ; deux textes voisins sont séparés par `{{ " " }}` ; un outil de souris qui double un
  menu ou un raccourci (▶, « + » et « ⋯ » d'une ligne de l'arbre, × d'un onglet) est `aria-hidden` ; ce
  qui défile sans contrôle est une région nommée qui prend le focus ; `useId()` pour tout identifiant
  cité par `aria-*`. Avec « animations réduites », aucune transition.

## Page d'une requête

Référence : `docs/plan-requete-allegee.md` (cas RA1 à RA12, règles R1 à R7), écrans 5.1-a à 5.1-i,
3.2-a, 4.2-b et 4.5-a à c.

- Forme commune aux pages requête, test et contrat : une barre (titre à gauche, « ⋯ » puis un seul
  bouton plein à droite), une liste, un détail. Une commande rangée sous « ⋯ » garde son nom, son
  raccourci et ses conditions ; aucune n'est supprimée (R4).
- `RequestEditor.vue` : ligne de titre, adresse et alertes sur toute la largeur, puis deux volets,
  « Envoi » et « Réponse » (créneau `response`, rempli par `RequestTab`), côte à côte ou l'un sous
  l'autre ; la réponse s'en distingue par un trait et le fond `--color-bg`, le même dans sa fenêtre.
  Ce qui n'aide que dans un cas ne se montre que dans ce cas (R7) : environnement quand la
  barre latérale de la fenêtre ne le montre pas (`useSidebarVisible`), « Modifié depuis l'envoi ·
  Revenir », « Non enregistré · Réessayer », variable inconnue, secret en clair.
- Onglets fixes par nature de requête, jamais selon le contenu (R3 ; vide, un onglet est estompé) :
  `lib/editorTabs.ts` (Paramètres, En-têtes, Corps, Auth ; sous « ⋯ » : Réglages, Données,
  Documentation, Équipe) et `lib/resultTabs.ts` (Réponse, Assertions, Variables ; sous « ⋯ » :
  Envoyé, Chronologie, Historique, Réponses attendues, réponse dessous ou à côté). Une section
  choisie sous « ⋯ » rejoint la rangée ; l'onglet choisi est gardé par requête (store `editorView`).
- Une réponse ne change pas l'onglet choisi (R6) ; seul « Attendues », qui décrit le contrat, laisse
  sa place à « Réponse ». Une erreur d'envoi passe devant jusqu'au prochain envoi ou au choix d'un
  autre onglet (`editorView.isAhead`, `followSend`).
- `ResultSide` tient la rangée, les faits au bout (code, durée, taille) et le bouton de sa fenêtre
  (« Ouvrir la réponse dans une fenêtre », aussi sur la barre des cas de `CaseView`),
  `ResponsePanel` les états (chronologie en direct, échec, réponse), `ReceivedResponse` les
  assertions en échec en bandes (trois au plus) et la partie montrée (Corps, En-têtes, Aperçu ou
  Messages).
- Assertions et variables se règlent à côté de la réponse. `AssertionsEditor` est une seule liste :
  chaque assertion est modifiable et porte son résultat ; en échec, `AssertionFailure` donne son
  message, « Ignorer pour ce résultat » et « Créer une anomalie ». L'éditeur les garde quand la
  réponse a sa fenêtre (`alone`), où `ResultAssertions` ne fait que les lire.
- Choisir POST, PUT ou PATCH sur un corps « Aucun » ouvre un corps JSON prêt à remplir (RA4,
  `lib/body.ts`). Un corps JSON ou XML vide ne part jamais, ni son `Content-Type` (R1,
  `Body::is_blank` dans le cœur ; envoi, en-têtes annoncés, cURL) ; une enveloppe SOAP n'est pas
  concernée.
- Tableaux de paires : `useReadyRow` tient la ligne prête du bout (R5). Elle n'entre dans la requête
  qu'à la première lettre, sans perdre le curseur ; une ligne redevenue vide s'en va quand le
  tableau perd le focus.

## Page d'un test

Référence : `docs/plan-test-une-page.md` (cas PT1 à PT17, règles R1 à R9), écrans 4.2-a à 4.2-c,
4.3-a à 4.3-i, 4.6-a, 4.6-b et 4.11-a.

- `TestTab.vue` est la seule page d'une étape (R2) : `TestBar` (dossier, nom, dernier résultat,
  étiquettes, « ⋯ », puis « ▶ Exécuter », seul bouton plein), `StepList` ou `FlowDiagram` à gauche,
  l'étape montrée à droite : `RequestPane` (partagé avec `RequestTab`) pour une requête, `StepPanel`
  pour une autre nature. « Propriétés » et « Qualité », sous « ⋯ », prennent la place des étapes.
- L'étape montrée appartient à l'onglet et vit dans le cœur (`Tab.step` : `ShownStep`, une requête
  par son chemin, une autre nature par son identifiant ; `layout_show_step`) : elle suit les
  renommages, et sa requête est la requête active. Sans choix, la première en échec, sinon la
  première (`defaultStep` de `lib/flow.ts`) ; ni un envoi ni une exécution n'en change, sauf une
  étape manuelle qui attend (R5).
- N'ouvrez jamais une étape dans un onglet de requête : `workbench.openRequest` ouvre son test,
  l'étape montrée. `useStepTabs` (monté par `App`) change en onglet de test celui d'une requête
  devenue étape, et l'inverse (`layout_become_test`, `layout_become_request`).
- Chaque étape d'un test ouvert garde son brouillon et s'enregistre seule, montrée ou non ; fermer,
  déplacer ou détacher l'onglet passe par `useDrafts.saveTest`.
- Valeur reçue (PT8 à PT10) : une valeur du corps ou d'un en-tête se glisse (`lib/valueDrag.ts`,
  type `application/x-arnod-value`, refusée partout par défaut) vers une étape qui suit celle qui
  l'a reçue (`useValueDrop`, R6), sur « Assertions » ou « Variables » (`ResultSide`) ; un clic ouvre
  les mêmes actions (`ValueMenu`). La variable qui la lit déjà est reprise, sinon créée
  (`workbench.addExtraction`, R7) ; « Annuler » passe par `undoChange`. Un champ où le cœur remplace
  les variables porte `data-variables` (posé par `v-variables`, ou écrit sur le champ d'une étape) :
  c'est ce qui lui fait recevoir la valeur, jamais au milieu d'une variable (`besideReference`).
- Dans la page d'un test, seul « Exécuter » est plein (R3) : « Envoyer » d'une étape et les actions
  d'un conflit avec le disque (`ConflictPanel`, `inTest`) sont en contour ; pendant une étape
  manuelle, « Arrêter » l'est, « Réussi » est plein.

## Page d'un contrat

Référence : `docs/plan-contrat-une-page.md` (cas CO1 à CO12, règles R1 à R8), écrans 3.1-e à 3.1-g et
6.6-c.

- `ContractTab.vue` : `ContractBar` (« Contrats › », nom, version, dernière exécution, « ⋯ »,
  « ▶ Exécuter tout »), `EndpointList` à gauche, l'endpoint montré à droite : `RequestPane`
  (`in-contract`) pour une requête, `OperationPanel` pour une opération qui n'en a pas.
  `ContractSource` (« Source », sous « ⋯ ») prend la place des deux ; un contrat vide ou illisible
  s'ouvre dessus. « Générer des tests… », « Créer un mock » et « Sécurité… » sont aussi sous « ⋯ ».
- Un endpoint garde son onglet, au contraire d'une étape (R2) : la barre latérale et la recherche
  l'y ouvrent, la page du contrat le montre sur place (« Ouvrir dans un onglet » sous son « ⋯ »). Le
  brouillon et la réponse sont les mêmes, par la clé de la requête : deux éditeurs peuvent la montrer
  à la fois.
- L'endpoint montré vit dans le cœur (`Tab.step` : une requête par son chemin, une opération sans
  requête par sa clé, `ShownStep::Other`) et donne la requête active. `useShownItem`, commun au test
  et au contrat, accorde l'onglet et la page ; l'endpoint choisi (store `contracts`) le reste, ni un
  envoi ni une exécution n'en change ; sans choix, le premier en échec, sinon le premier qui a une
  requête (`defaultEndpoint`, R5). Agir dans l'endpoint montré le choisit.
- Rien ne s'écrit sans un geste qui le dit (R6) : un clic sur une ligne « Créer » crée la requête et la
  montre (`createShown`), « + Créer les requêtes (N) » crée celles qui manquent ; ↑ ↓, Début et Fin ne
  font que choisir.
- L'exécution reste dans la page (CO5) : `contracts.runOf` rend le dernier run du projet s'il est celui
  du contrat, chaque ligne porte son résultat, le détail montre la réponse jouée.
- Un endpoint se glisse dans un test, ou s'y ajoute par « Ajouter à un test ▾ » (`AddToTestMenu`) :
  il est copié (« Copier et déplacer »). Une requête supprimée hors d'Arnod avec un brouillon garde sa
  ligne jusqu'à la décision (CO12).
- `useDrafts.saveContract` enregistre les endpoints et la source d'un contrat avant de fermer, déplacer
  ou détacher son onglet ; `pruneEditors`, `useTabInfo` et `isRunning` comptent ses endpoints
  (`workbench.contractEditors`, `contracts.requestsOf`).
- « Envoyer » est le seul bouton plein (R3) ; quand il n'y a rien à envoyer, c'est ce qui manque :
  « Créer les requêtes », ou « Enregistrer » de la source.

## Accueil d'un projet

Référence : `docs/plan-accueil-du-projet.md` (cas PA1 à PA10, règles R1 à R9), écrans 1.2-d à
1.2-d septies et 1.1-a à 1.1-a ter.

- Un clic sur le nom d'un projet dans la barre latérale montre son accueil (`showHome` de
  `useProjectActions`) ; seul le chevron le plie. Sans onglet ouvert, l'accueil prend la zone vide ;
  sinon, c'est un contenu (`home`, `⌂`) ouvert en aperçu, qu'un double-clic garde. Un projet choisi
  dans la recherche y mène aussi.
- `ProjectHome.vue` : `HomeBar` (nom, « ⋯ », « + Nouveau test », seul bouton plein, R5), `PasteField`,
  puis « À corriger » et « Récents » (`HomeList`), « Accès rapide » tant qu'aucun test n'a été joué,
  ou les quatre départs d'un projet vide (`HomeStarts`). Rien ne paraît avant que le projet soit lu.
- Coller crée tout ou rien (R2) : `tree_create_from_text` (`Workbench::create_from_text`).
  `tree/paste.rs` (pur) comprend une adresse complète, avec ou sans sa méthode, `{{baseUrl}}/…` ou une
  commande cURL, et nomme le test (« GET orders 42 »), qui s'ouvre et part aussitôt. Une saisie
  refusée reste dans le champ, sa raison dessous. Dans « Non classés », c'est un essai
  (`useTrialSend`).
- Un secret lu dans les en-têtes d'une commande cURL va au coffre (R3, `Workbench::keep_secrets`,
  commun aux essais), sous un nom qui n'écrase aucune autre valeur (`curl::take_secrets_among`) ; si
  le coffre refuse, le test n'est pas créé.
- « Relancer » et ▶ rejouent sur place (`workbench.runSelection(…, stay)`) : pendant l'exécution, les
  lignes gardent leur place (`frozen`, R7) et les listes se refont à la fin. Un clic sur un test en
  échec l'ouvre sur l'étape fautive.
- Un fichier glissé sur la page suit la section « Glisser partout » : un contrat s'ajoute
  (`ContractSource::File` : son contenu, jamais pris pour une adresse à lire), une collection remplit
  « Importer ».
- Page d'un workspace (`WorkspaceHome.vue`, PA9) : « + Nouveau projet » est son seul bouton plein ;
  renommer (F2), couleur, ajouter un projet existant, ouvrir un dossier et importer sont sous « ⋯ ».
- Faux cœur : `tests/fakePaste.ts`, `tests/fakeStatuses.ts`, `tests/fakeHome.ts` (projet déjà joué).

## Barre latérale du projet

Référence : `docs/plan-barre-laterale-projet.md` (cas B1 à B6), maquette « Arnod - Barre latérale
du projet » (option a), captures `docs/maquettes/6*.png`.

- Un projet = `SidebarProject.vue` (1.2-h, variante en bandes) : chevron dessiné, nom en 15 px
  (sans pastille-lettre ; le bac de « Non classés »), puis + (ajouter) et ⋯ (autres, aussi sur un
  projet replié), visibles au survol, au focus et sur le projet ouvert ; pas de ▶ : un run du
  projet mêlerait contrats et tests, un contrat, un dossier ou un test s'exécute depuis sa ligne.
  Replié, sa pastille d'environnement à droite du nom (`EnvironmentChip` `variant="project"`, sans
  ▾) ; déplié, le sélecteur dessous (`variant="block"`, largeur de la recherche), puis ses
  sections, toutes dépliables (chevron), « Templates » comprise, et les arbres :
  `ContractsSection` (« Contrats de service », avec les requêtes liées) et `TreePanel`
  (« Référentiel de tests » : les requêtes sans contrat), dont les créations passent par leurs
  méthodes exposées. En tête de la barre latérale, le champ-bouton
  « Rechercher… Ctrl+K » ouvre la palette ; « Projets · N » n'est lu que par les lecteurs d'écran.
- Le référentiel parle métier (1.2-h) : ni GET ni POST devant une requête ou une étape
  (`TreeRow`), ni icône de dossier ou de fiole ; le numéro de l'étape tient la colonne de tête, à
  la place du chevron. Un test montre toutes ses étapes dans l'ordre du schéma, templates,
  conditions ou scripts compris (`TreeNode::Folder.flow_steps`, calculé par le cœur) ; une étape
  qui n'est pas une requête ouvre l'onglet du test, l'étape choisie. Un dossier en 600, un test ou une requête en 400. Les méthodes restent sous
  les contrats, sur leurs opérations (`ContractsSection`), neutres (mono 11 px estompé, 40 px) ;
  un contrat n'a ni badge ni pastille, sa version est en texte estompé. Une opération garde la
  colonne de tête pour son chevron (réponses attendues, autres requêtes), puis sa méthode.
- Toute ligne de la barre latérale suit la grille `--tree-pad` (6 px), `--tree-indent` (20 px),
  `--tree-lead` (14 px : chevron, numéro d'étape) et `--tree-gap` (6 px), définie par
  `AppSidebar` : le projet au niveau 0, l'icône d'une section (16 px) sous le nom du projet, les
  lignes de premier niveau d'un arbre au niveau 2 (`padding-left: pad + indent × niveau`), 28 px
  de haut, 2 px entre deux lignes ; une nouvelle ligne la reprend au lieu de marges propres. Son
  survol est le voile `--tree-hover` (texte à 8 %), la sélection reste `--color-accent-soft`.
- Sections (`SectionHeading`, 1.2-h) : icône, nom en 600, puis un chevron après le nom (toute
  section passe `expanded`, « Templates » comprise) ; replié, le nombre au bord droit et le « + »
  au survol ou au focus ; déplié, le « + ». Aucun trait entre les sections.
- Bandes (1.2-h) : une section dépliée porte `band--open` (fond `--color-bg`, 4 px plus large que
  ses lignes de chaque côté, style dans `AppSidebar`) et son `SectionHeading` en est la tête
  (`--color-chip`, collée au défilement, trait dessous une fois collée). Un trait de rattachement
  (`--tree-line`) descend sous l'icône de la section, puis sous le chevron de chaque dossier,
  contrat, ressource ou opération ouverts. Au bord droit, en texte, jamais en pastille :
  « réussies / exécutées » estompé (`StatusCount`), puis la colonne des marques ✓ / ✕, commune
  aux dossiers et aux requêtes (`StatusMark`) ; un test se lit comme une requête, sa marque seule.
- Menus par `BaseMenu` (entrées `radio`, `swatch`, `tag`, `detail` pour les environnements ; `group`,
  le titre d'un groupe d'entrées ; `note`, une précision ou pourquoi une entrée est grisée) ; pas
  de texte d'aide vide : une ligne d'ajout (« + Nouvelle requête », « + Ajouter un contrat »).
- Raccourcis : Ctrl+N (nouvelle requête) et Ctrl+Maj+E (environnements) sur le projet de l'onglet
  actif, sinon le projet ouvert, sinon le premier déplié.

## Accueil, catalogue des étapes et Non classés

Référence : `docs/plan-accueil-non-classes.md` (cas A1 à A5, K1, K2, N1 à N5, règles R1 à R12) et
l'étude `docs/etude-catalogue-etapes.md` (catalogue synchronisé, non implémenté).

- Une nature d'étape est une **définition** (données : famille, moteur, champ principal, règles de
  reconnaissance, formulaire déclaratif) exécutée par un **moteur** du cœur. Seule REST existe
  (`src-tauri/steps/rest.json`, moteur intégré `http`, version d'interface 1). Une définition est
  validée (`steps::definition::validate`) : format, moteur connu, champs uniques, `visibleWhen`
  vers un choix placé avant. Pour une nouvelle nature : une définition, un moteur, les familles et
  natures de champ restent fermées (miroirs `StepFamily`, `StepFieldKind` testés).
- La source du catalogue est l'index signé de la V6 (section « Catalogue des étapes signé ») :
  seule REST reste une définition intégrée hors index (`steps/rest.json`).
- Accueil (`FirstRun.vue`) et « Tous les projets » : une entrée « Essayer une étape » (`TryStep`,
  « Auto ▾ » ou la nature choisie, « Essayer » pour toute nature, plein quand une nature est choisie,
  aide derrière « ? ») ; le cœur reconnaît la nature (`steps_detect`, une méthode en tête passe dans le
  formulaire) ; la nature choisie ouvre son formulaire sous l'entrée et réduit créer / importer à une
  ligne. Le
  formulaire est généré depuis la définition (`NatureForm.vue`), jamais écrit à la main par nature.
  Une ligne du tableau de « Tous les projets » ouvre son projet au clic et par Entrée ; le
  formulaire du premier lancement n'a que Nom et Dossier (le rangement est proposé ensuite).
- « Non classés » est un vrai projet par poste (`inboxProjectId` dans `arnod.json`), créé au
  premier essai dans `<emplacement par défaut>/Non classés`, premier de la liste, jamais dans un
  workspace (refusé par le cœur), avec son icône de bac. `trial_send` envoie dans l'environnement
  « Local », crée ou enrichit le contrat déduit de l'origine (`contracts/<hôte>.yaml`, OpenAPI 3.1
  marqué `x-arnod-deduced`, version masquée dans l'interface) et range « Essai N » dans le dossier
  du serveur, liée à son opération, vérifications proposées et exemple compris. Un contrat écrit
  à la main n'est jamais modifié ; un contrat déduit illisible refuse l'essai.
- Couleurs des familles : jetons `--color-family-*` (texte, fond, bord) des deux thèmes, contrastes
  vérifiés dans `tests/theme.spec.ts`.

## Corps de la réponse

Référence : `docs/plan-mvp-a-reponse.md` (lot A, cas F1 à F8, règles R1 à R10), écran `5.1-b bis`.

- Le cœur met en forme et filtre (`src-tauri/core/src/response/`, pur) : format détecté d'après
  `content-type` (`response_render`), aperçu HTML en arbre de balises sûres sans attribut
  (`response_preview`, ni `v-html` ni cadre), filtre JSONPath RFC 9535 (`response_filter`, crate
  `serde_json_path`) dont une expression invalide revient en français dans `FilterResult.error`.
- Chaque valeur JSON mise en forme et chaque correspondance portent le même chemin canonique
  (`$.items[0].sku`) : l'interface surligne en comparant des chemins, jamais en relisant le JSON.
- Une correspondance porte la vérification qu'elle donne (`FilterMatch.assertion`, cible
  `body.…` sans joker) ; le store `response` l'ajoute au brouillon, qui s'enregistre seul. Un clic
  sur une valeur du corps ou d'un en-tête ouvre `ValueMenu` (assertion, variable, étape qui suit),
  qui relit son chemin canonique par `response_filter` (AM32) ; elle se glisse aussi (« Page d'un
  test »). La valeur extraite est marquée « → nom ».
- Filtrer et copier sont des icônes au bout de la rangée « Corps | En-têtes » ; format, retour à la
  ligne, enregistrer et effacer sont sous son « ⋯ » (`ReceivedResponse`, RA7). Le filtre ne porte que
  sur le corps, jamais sur l'aperçu HTML.
- Enregistrer passe par `response_save` (sélecteur natif appelé depuis Rust) ; effacer par
  `response_clear` (`ResultBook::clear_undoable`, diffusé par `arnod://resultat`), qui rend un jeton
  pour « Annuler » (`response_clear_undo`, `MAX_CLEARED` réponses gardées, refusé si la requête a
  été renvoyée depuis). « Ignorer pour ce résultat » se reprend par `result_unignore_check`. Un
  corps tronqué à 5 Mo est signalé à la copie et à l'enregistrement.

## Lot D - Barre latérale

Référence : `docs/plan-mvp-d-barre-laterale.md` (cas F1 à F5, D1, D2, M1, M2, E1 à E3, W1, règles
R1 à R6), écrans 1.2-e, 1.2-d, 1.2-a ter, 3.2-a3 et 1.1-a.

- Filtre du référentiel (`TreeFilter.vue`, `lib/treeFilter.ts`, pur et testé) : filtre d'affichage
  fait dans l'interface (Q4 du plan d'ensemble), sur `TreeNode` (`url`, `tags` fournis par le cœur).
  Termes cumulés : `#mot` (début d'étiquette), méthode en capitales, sinon nom ou adresse sans casse
  ni accents. Pendant un filtre, les dossiers sont dépliés sans toucher à l'état replié enregistré.
  Le champ « Filtrer » n'est montré que pour le projet ouvert ; Ctrl+F ne vaut que quand la barre
  latérale a le focus.
- État d'affichage propre à la fenêtre dans le store `sidebar` : texte du filtre par projet,
  sections dépliées, réponse attendue à ouvrir (`openExample`, servie par `ResultSide` et
  `ExpectedResponses`), nombre de contrats des cartes (`contract_count`, sans lire les contrats).
- `SectionHeading` avec `expanded` : section repliable ; une section vide est repliée par défaut,
  dépliée elle montre sa ligne d'ajout ; le nombre n'est montré que replié.
- Sous un contrat, la ligne d'une opération **est** son endpoint (première requête liée) : clic,
  statut, nombre de réponses attendues (`LinkedView.examples`) et menu ⋯ ; dépliée, ses réponses
  attendues par code, puis les autres requêtes de l'opération.
- Projet vide (ni requête ni contrat) : son accueil montre quatre points de départ (section
  « Accueil d'un projet ») ; l'ajout d'un contrat passe par `useContractAdd`, partagé avec
  `ContractsSection` : une seule fenêtre
  (`ContractDialog`) propose de coller un texte ou une adresse (reconnue par
  `contract::file::pasted_address`), un fichier ou un contrat vide.
- Menu « + » du projet : Nouveau test (Ctrl+N), Requête libre, Nouveau dossier (Ctrl+Maj+N),
  Ajouter un contrat…, Importer…, Nouvel environnement… ; une création déplie la section
  concernée.

## Saisie, texte et cURL

Référence : `docs/plan-mvp-b-saisie-curl.md` (cas SA1 à SA6, TX1 à TX4, CU1 à CU4, règles R1 à
R13), écrans `5.1-b ter`, `5.1-b quater`, `2.1-a sexies`.

- Le cœur décide : `input/` (pur) calcule variables connues et inconnues, en-têtes ajoutés à l'envoi
  et listes en texte ; `curl/` (pur) lit une commande cURL (syntaxe bash) et écrit celle d'une
  requête. L'interface ne fait que souligner (`lib/variables.ts`, directive `v-variables`, calque
  transparent sur le champ, retiré après lui : `unmounted`, jamais `beforeUnmount`) et compter.
- `request_input` est appelée 250 ms après une frappe : elle lit environnements et `local.json`,
  jamais le coffre. `request_curl` lit le coffre pour remplacer chaque secret par une variable du
  shell (`$TOKEN`, `$API_KEY`, `-u "user:$PASSWORD"`) : aucun secret dans une commande copiée.
  « Copier en cURL » (Ctrl+Maj+C) est sous le « ⋯ » de la requête : il copie aussitôt et montre la
  commande sous « ⋯ » (`CurlWindow`).
- Une valeur dynamique `{{$…}}` n'est jamais inconnue. Les variables de dossier et de collection
  sont connues ; leur remplacement à l'envoi relève de `request/resolve.rs`.
- Les variables connues passent de `RequestEditor` aux éditeurs par `provide(KNOWN_VARIABLES)` ; un
  nouveau champ de requête qui accepte `{{…}}` lit `useKnownVariables()` et prend `v-variables`.
- `PairsEditor` avec `text-format` (`header`, `query`) offre « Éditer en texte » (icône de l'en-tête
  du tableau) : lecture et écriture par `pairs_from_text` / `pairs_to_text`, descriptions gardées par
  nom, une ligne illisible bloque le retour au tableau. La description d'une ligne se montre sous
  elle, remplie ou demandée par son icône.
- Une commande cURL collée est reconnue par la règle `curl` de la définition REST (champs `method`,
  `headers`, `bodyType`, `body`) : le jeton sort du texte (`{{token}}`), reste en mémoire dans
  l'interface et ne va au coffre (variable locale secrète de « Local » de « Non classés ») qu'à
  l'envoi de l'essai (`trial_send`, `secrets`), réponse masquée.

## Import Bruno

Référence : `docs/plan-mvp-c-import-bruno.md` (cas IM1 à IM6, règles R1 à R11), écrans `2.3-a`,
`2.3-b` et `2.3-f`.

- Un seul « Importer » : le cœur reconnaît le format (`import::detect`, sans écriture) : collection
  Bruno en `.bru` (dossier avec `bruno.json`), projet Arnod ou OpenCollection (ajouté tel quel),
  contrat OpenAPI (rangé dans `contracts/`). L'interface ne demande jamais d'où vient l'utilisateur.
- Les fichiers d'origine ne sont jamais écrits : une collection Bruno devient un nouveau projet
  (`AppState::create_project_with`, dossier retiré en cas d'échec) ou un nouveau dossier, au nom
  libre, d'un projet (réglages de la collection dans son `folder.yml`, environnements complétés).
- `src-tauri/core/src/bruno/` : `parse` (analyseur `.bru` écrit à la main, blocs inconnus gardés bruts),
  `read` (disque, `.env`), `convert` (pur : fichiers OpenCollection validés contre le schéma et
  rapport) ; tests sur la collection d'exemple `bruno/fixtures/boutique/`. Un bloc ou une option
  sans équivalent est signalé, jamais inventé.
- Correspondances fixes : `vars:post-response` → action `set-variable` `after-response` (sélecteur
  `jsonq`, expression de Bruno telle quelle) ; scripts et `tests` → `runtime.scripts`, exécutés
  à chaque envoi depuis la V4 (« Scripts ») ; `{{$…}}` gardé ; `vars:secret` et `{{process.env.X}}` → variables locales sans valeur,
  une valeur lue dans `.env` va au coffre.
- Rapport : `ImportReport` gardé sur le poste (`projects/<id>/import.json`), montré dans l'onglet
  `importReport` (`ImportReportTab`, rouvert par « Rapport d'import » du menu ⋯ du projet) ; chaque
  élément signalé cite son fichier et son bloc d'origine.
- « Importer… » d'« Ajouter un projet » passe par l'import unique (AM40). Fenêtre « Importer »
  (AM41) : `ImportSource.environments` et `secrets` (noms qui ressemblent à un secret,
  `import::looks_secret`) ; `ImportOptions` (`environments` : cible de chaque environnement,
  `secretsLocal`) est appliqué par le cœur (`import::apply_options`) avant l'écriture.
- Script Bruno du rapport (AM42) : `import_script` (`accept` ou `replace`) le retire du fichier où
  l'import l'a gardé (`runtime.scripts` d'une requête, `request.scripts` d'un `folder.yml` ou de la
  racine) et marque l'élément `accepted` ou `replaced` ; `import_script_undo` le remet.
  « Remplacer par une assertion… » ouvre la requête sur une assertion ajoutée
  (`sidebar.openNewAssertion`, servie par `RequestEditor`).

## Tests, étapes et variables

Référence : `docs/plan-mvp-e-tests-etapes.md` (lot E : cas TE1 à TE5, EX1 à EX5, VD1 à VD4, NT1, NT2,
MV1, MV2 ; règles R1 à R12), maquettes 4.2-a, 4.2-b bis, 5.1-h, 4.1-b.

- Un **test** est un dossier qui contient au moins une requête et aucun sous-dossier
  (`TreeNode::Folder.test`, calculé par `tree::read`) ; ses étapes suivent `info.seq` puis le nom.
  « Nouveau test » (`tree_create_test`) et « + Étape » (`tree_add_step`) posent `seq`. Une requête
  liée à un contrat n'est jamais une étape, et un run de contrat n'a pas de test.
- Run (`workbench.rs`) : unités `run_units` (étapes consécutives d'un test ensemble, requête hors test
  seule), concurrentes entre elles ; dans un test, une étape à la fois, arrêt à la première en échec
  ou en erreur, les suivantes `skipped` (« Non jouée », statut inchangé). `RunView.tests`
  (`run_tests`) donne le verdict de chaque test ; « Relancer les échecs » rejoue un test entier.
- **Extraction** = action OpenCollection `set-variable` hors phase `before-request`
  (`Request.extractions`, source `body.id`, `headers.Nom`, `status`, `request.body.…` écrite
  `req.…`) ; les autres actions restent conservées (`preserved`). Valeurs extraites : variables
  d'exécution, passées aux étapes suivantes du test, puis gardées par projet pour la session
  (`Workbench::runtime_variables`) ; elles priment sur l'environnement. Portée (`Extraction.scope`,
  `variable.scope`, AM44) : « le test » (`runtime`) ou « l'environnement » (`environment` : la
  valeur devient aussi une variable locale, poste, de l'environnement de l'envoi, déclarée au
  besoin, jamais une variable partagée) ; `request`, `folder`, `collection` sont gardées et
  appliquées comme `runtime`.
- **Valeurs dynamiques** `{{$nom}}` (noms de Bruno, `request/dynamic.rs`, sans crate ajoutée) :
  tirées par `resolve.rs` à chaque occurrence, jamais inconnues (un nom inconnu part tel quel).
  `SendOutcome.sent` porte ce qui est parti (masqué), les valeurs tirées (avec leur source si elles
  forment seules une valeur envoyée), les variables lues et les valeurs extraites (« Envoyé », sous
  le « ⋯ » de la réponse, `SentPanel.vue`) ; « Garder » ajoute l'extraction de la valeur envoyée.
  `Sent.environment` donne l'environnement de l'envoi (écrit au-dessus de la réponse seulement s'il
  n'est plus l'environnement actif) et `UsedVariable.source` l'origine de
  chaque variable (`environment`, `local`, `extracted`), calculées par le cœur (AM28, AM29).
- Le cœur garde la requête envoyée avec le résultat (`RequestResult.request`) ; le store compare le
  brouillon (JSON aux clés triées) pour « Modifié depuis l'envoi · Revenir », dans la ligne de titre
  (`isChangedSinceSent`, `revertToSent`).
- Contenu `test` : section « Page d'un test ». Onglet « Variables » de la réponse
  (`VariablesEditor.vue`, « Utilisée par » : `request_variable_users` ; une source XPath pour une
  requête SOAP).
- Les variables extraites par les étapes précédentes du test (`tree::extracted_before`) et les
  variables d'exécution de la session sont connues de `request_input` : jamais soulignées
  inconnues. Une valeur `$…` fournie par l'appelant (copie cURL) n'est pas tirée.
- « Extraire dans une variable » du filtre JSONPath (`ResponseFilter.vue`, store `response`)
  ajoute l'extraction de la correspondance courante (`workbench.addExtraction`).

## Essais : chemins généralisés et transfert

Référence : écrans `2.2-c` et `2.2-b`.

- `trial/generalize.rs` (pur pour `template`, disque pour le reste) : un segment qui ressemble à
  un identifiant (nombre, UUID, mot de 6 caractères ou plus mêlant lettres et chiffres) donne un
  chemin généralisé (`/orders/{id}/tracking`, dernier paramètre `id`, les autres `<ressource>Id`).
  `trial_generalization` le propose, `trial_generalize` déplace l'opération du contrat déduit
  (fusionnée si le chemin existe) et fait suivre les requêtes liées, `trial_keep_path` l'écarte
  (`x-arnod-path-kept`). Un essai suivant au même chemin rejoint l'opération généralisée
  (`deduce::add_exchange`).
- Un essai devient l'étape 1 d'un nouveau test (2.2-b), sans lien au contrat, par le transfert
  (`tree/transfer.rs`, destination `NewTest`, annulable) : nom tiré de l'opération
  (`test_name_from`), dossier proposé d'après les autres tests de l'opération, ou étape d'un test
  existant qui l'appelle. L'essai quitte la boîte ; un endpoint, lui, est copié (« Copier et
  déplacer »). Un dossier qui ne range que des requêtes liées n'est pas un test
  (`tree::is_test`). `trial::transfer` (`trial_transfer`) ne sert plus à l'interface.
- Interface : `TrialGeneralize.vue` sous l'adresse de toute requête liée à un contrat déduit ; un
  seul « Ranger ▾ » dans la ligne de titre d'un essai de « Non classés » (`TrialFiling.vue` :
  « Comme test du référentiel… », `TestTransferDialog.vue` ; « Dans un projet… »,
  `TrialFilingDialog.vue`, liste `ChoiceList`). Plus de carte « Requête au point ? ».
- « Ranger dans un projet… » (2.2-d, « Ranger ▾ » d'un essai ou menu ⋯ d'un contrat déduit de
  « Non classés », `TrialFilingDialog.vue` : projets du workspace, le dernier ouvert en tête,
  « Créer un projet… ») : `trial::filing::file_into` (`trial_file`) déplace les essais sous une
  copie du contrat, ou sous un contrat du projet (opération qui sert le chemin, adresse en
  `{{baseUrl}}` ; un contrat du projet n'est jamais modifié ; un essai sans opération reste). Le
  contrat déduit quitte la boîte quand plus rien n'y est lié. « Annuler » (`trial_file_undo`)
  remet chaque fichier touché.

## Étiquettes proposées à la saisie

Référence : écran `4.9-a`.

- `TagsEditor.vue` (pastilles et champ d'ajout de `RequestEditor`) propose les étiquettes du projet
  avec leur nombre de requêtes, puis « + Créer « … » » : comptage d'affichage dans `lib/tags.ts`
  (pur, testé) sur les `TreeNode.tags` fournis par le cœur, sans casse ni accents.
- Motif combobox : ↑ ↓, Entrée ajoute la proposition choisie (sinon le texte), Échap annule.

## Valeurs dynamiques à la saisie

Référence : écran `5.1-h` (liste ouverte à la frappe de `{{$`).

- Le cœur fournit noms, descriptions et un exemple tiré (`dynamic_values`, `request::dynamic::catalog`,
  ordre de `NAMES`) ; le store `input` les lit une fois (`loadDynamicValues`).
- `DynamicValuesMenu.vue` (monté par `RequestEditor`) écoute les champs marqués par `v-variables`
  (`data-variables`) : `lib/dynamicValues.ts` (pur, testé) repère la saisie au curseur, filtre et
  insère `{{$nom}}`. Motif combobox : le champ garde le focus, ↑ ↓, Entrée ou Tab, Échap.

## Lot H - Réseau et authentification

Référence : `docs/plan-mvp-h-reseau-auth.md` (cas PR1 à PR6, EC1 à EC6, OA1 à OA5, CK1 à CK4,
règles R1 à R15), écrans 1.6-e, 5.1-i, 3.4-a, 3.4-g.

- Tout envoi (requête, run, essai, jeton) passe par `network::Network` (tenu par
  `Workbench::network`) : client reqwest construit une fois pour les préférences du poste et
  reconstruit quand elles changent (`network.json` dans le dossier de données, écriture atomique,
  mot de passe du proxy au coffre). `http::send` sans préférences ne sert qu'aux tests.
- Proxy : du système (variables `HTTPS_PROXY`/`HTTP_PROXY`/`NO_PROXY`, puis registre Windows lu par
  `windows-registry` derrière le trait `SystemProxySource`), aucun ou manuel ; exceptions `*`,
  `<local>`, `.domaine`.
- TLS : autorités du système (`rustls-native-certs`, repli sur les racines Mozilla) plus les
  autorités internes ; le vérificateur délègue à webpki et garde le certificat refusé pour
  l'expliquer. **La vérification n'est jamais coupée** : aucune option, aucun bouton ; une autorité
  s'ajoute après avoir montré sujet, validité et empreinte (`CertificateCard`).
- Un échec réseau est classé par `network::failure::classify` et voyage dans
  `CommandError.failure` (absent du JSON sinon) et `RequestResult.failure` ; `IpcError.failure` le
  rend à l'interface, `NetworkFailurePanel` l'affiche. Une nouvelle cause s'ajoute à `FailureCause`
  (Rust et `src/types/ipc.ts`) avec un test sur un serveur local (`network/tests.rs`, certificats
  construits par `network/testcert.rs`, sans clé versionnée).
- OAuth 2 : seul le flux `client_credentials` du schéma est géré (`AuthKind::OAuth2`, `type: oauth2`
  écrit tel quel, champs non gérés conservés) ; jeton en mémoire par projet, environnement, URL,
  client et portée, redemandé 60 s avant expiration et masqué partout (`Prepared.hidden`). Le
  secret client du projet va au coffre (variable locale secrète `oauth2ClientSecret`), jamais en
  clair dans `opencollection.yml`.
- Secrets masqués (ES4) : `Variables::mask` remplace un secret sous toutes ses formes écrites
  (`resolve::written_forms` : tel quel, encodé dans une adresse ou un formulaire, échappé dans un
  JSON ou un XML, en base64) ; les identifiants d'un en-tête `Basic` rejoignent `Prepared.hidden`.
  Une valeur dérivée d'un secret, ajoutée à l'envoi, s'ajoute à `Prepared.hidden`, jamais ailleurs.
- Cookies : magasin par projet et environnement (`network::cookies`), persistants dans
  `projects/<id>/cookies.json` (poste), de session en mémoire ; jamais ajoutés si la requête a son
  propre en-tête `Cookie` ; valeurs `HttpOnly` masquées.
- Authentification héritée (3.4-b, AM35) : « Type » propose « Hériter » ; la carte de
  `AuthEditor` lit le jeton par `network.tokenStatus` (sans toucher aux réglages ouverts) et
  `Sent.oauth2` (`SentToken`, jamais la valeur) donne la section « Jeton OAuth 2 » de l'onglet Envoyé.
- Une requête nouvelle (requête, étape, test) prend « Hériter » seulement si son adresse vise le
  projet (`environment::targets_project` : `{{baseUrl}}` en tête, ou hôte et port d'une `baseUrl`
  du projet), « Aucune » sinon (S13). Réglages du projet : la carte du jeton choisit son
  environnement (« Environnement : »), le secret client suit ce choix ; l'explication est derrière
  « ? ».
- Préférences : `PreferencesDialog` (Ctrl+, et `arnod://preferences` du menu Fichier, adressé à
  une fenêtre) ; une section de plus s'ajoute à `SECTIONS` et au type `PreferencesSection` du
  store `network`.

## Onglets et clavier

Référence : `docs/plan-mvp-f-onglets-clavier.md` (lot F : cas AP1 à AP4, TO1, TO2, CT1, CT2, CL1 à
CL3 ; règles R1 à R8), écrans 1.3-a, 1.3-b, 1.3-c et 1.4-j.

- Le cœur tient l'aperçu et l'ordre d'utilisation (`layout/`) : `Tab.preview` (au plus un par zone,
  remplacé sur place par le prochain aperçu, `Layout::open_tab`), `Zone.recent` (le plus récent
  d'abord, toujours complet, réparé à la lecture de `windows.json`). Un onglet déplacé, divisé,
  détaché, rattaché, ouvert sans aperçu ou modifié devient permanent (`layout_pin`).
- Seul un simple clic dans la barre latérale ouvre en aperçu (`openSelection(content, true)`) ;
  le double-clic ouvre sans aperçu. Toute ouverture par une action (créer, essayer, ouvrir la
  requête d'origine) reste permanente : n'y passez pas `preview`.
- Affichage seulement dans l'interface (`lib/tabs.ts`, pur) : onglets qui tiennent dans la barre
  (`fitTabs`, les autres sous « +N »), ◐ d'une exécution (`isRunning`), ordre de Ctrl+Tab
  (`byUse`). Fermer plusieurs onglets passe par `useTabActions().closeMany` (enregistre d'abord).
- Raccourcis par le code de la touche : Ctrl+Tab / Ctrl+Maj+Tab et Ctrl+J dans `ZoneArea`, Ctrl+\
  dans `AppShell`. Le menu natif « Fenêtre » porte leurs entrées sans accélérateur (il les ferait
  deux fois) et émet `arnod://raccourci` (`MenuShortcut`) vers la fenêtre visée.
- Place de la réponse : « Mettre la réponse dessous » ou « à côté » (« ⋯ » de la réponse, menu
  Fenêtre, Ctrl+J) passe de l'autre côté, ou revient à l'automatique (`nextPlacement`) ; barre
  latérale masquée :
  `WindowState.sidebarHidden` de la fenêtre principale, gardé dans `windows.json`.

## Fichiers modifiés hors d'Arnod

Référence : `docs/plan-mvp-i-fichiers-externes.md` (lot I : cas FE1 à FE7, règles R1 à R12), écran
`4.1-e`.

- `src-tauri/core/src/watch/` (branché aux fenêtres par `src-tauri/src/watch/app.rs`) : un observateur `notify` par projet ouvert (`Watchers`, démarré par
  `tree_load`, arrêté quand le projet est oublié ou introuvable), un fil qui regroupe les événements
  300 ms, un registre de l'état connu (empreinte de chaque YAML / JSON, dossiers). `.git/`, éléments
  cachés, `*.tmp` et `*~` sont ignorés.
- Toute écriture d'Arnod dans un projet passe par `opencollection::yaml::write` ou
  `contract::file::write_text` (qui appellent `watch::record_write`) ; une suppression ou un
  renommage appelle `watch::settle`. Une nouvelle écriture directe (`fs::write`, `fs::rename`) dans
  un projet doit faire de même, sinon son écho est pris pour une modification externe.
- Un lot est diffusé par `arnod://fichiers` (`FilesChange` : renommés, supprimés…), puis par
  `arnod://projet` (origine vide) pour chaque portée et chaque requête modifiée. Un renommage est
  reconnu à l'empreinte (un supprimé, un ajouté identique).
- `request_read` retient la version lue (`watch::acknowledge`) ; `request_save` refuse
  (`changedOnDisk`) d'écrire sur une version plus récente. Le store passe alors l'onglet en conflit
  (`Editor.conflict`, `ConflictPanel.vue`) : l'enregistrement automatique est suspendu, le cœur
  compare (`request_conflict`, `watch::conflict::compare`, pur) et fusionne
  (`request_conflict_resolve`). L'ancien bandeau « Modifiée dans une autre fenêtre » n'existe plus.
- Un fichier de requête illisible n'est jamais réécrit (`request::file::write` le refuse).

## Démarrage et erreurs

Référence : `docs/plan-mvp-g-demarrage-erreurs.md` (lot G : cas DL1, ER1 à ER3, VR1, SU1, SU2 ;
règles R1 à R8), écrans 0.3-a, 0.3-b, 0.3-b bis, 0.3-b ter.

- Un fichier d'état (`arnod.json`, `windows.json`) illisible, plus récent, verrouillé ou un dossier
  de données inaccessible donne un `startup::Failure` : rien n'est lu ni écrit (pas même
  `windows.json` à la sortie) tant que l'utilisateur n'a pas choisi. Le cœur décrit l'écran
  (`startup::describe`, pur : cause, ce qui est intact, deux issues dont la recommandée en premier,
  détails, adresse de l'issue) ; `StartupProblemScreen.vue` affiche tel quel.
- « Repartir d'un état vide » renomme le fichier (`.format-N`, `.illisible`, puis `-2`…), jamais ne
  le supprime ; un verrou est réessayé seul (2, 4, 8 s, `startup_retry` automatique) puis à la main.
- Navigateur et explorateur : programme du système par chemin absolu (`startup::open_external`),
  sans plugin ni permission ; à défaut, l'adresse de l'issue est copiée. Rien n'est envoyé seul.
- `arnod.json` porte `writtenBy` (version d'Arnod qui l'a écrit), cité par une version plus ancienne.
- Fenêtres créées cachées (`visible: false`, `.visible(false)` des détachées) : `App.vue` appelle
  `window_ready` après le premier rendu ; `windows::show_later` les montre après 300 ms sinon, avec
  le squelette (`StartupSkeleton`), jamais un écran « Chargement… ».

## Dossiers

Référence : `docs/plan-alignement-maquette.md`, lot E (AM36 à AM39 ; décisions Q3, Q4), écrans
4.1-a, 4.1-a bis, 4.1-a ter et 5.2-d.

- Un clic sur un dossier ordinaire ouvre sa vue (contenu `folder`, `FolderTab.vue`, en aperçu) ;
  son chevron le plie. La vue compte pour l'affichage sur `TreeNode` (`lib/tree.ts` :
  `folderSummary`, `testCount`) et les statuts ; « + Test » nomme le test sur place
  (`tree_create_test` avec `name`). « Nouveau sous-dossier », « Étiquettes… », « Créer un template de ce
  dossier » et « Copier la commande » sont sous son « ⋯ ».
- Ordre d'un dossier : rang (`info.seq` d'une requête, du `folder.yml` d'un dossier), puis les
  dossiers avant les requêtes, puis le nom (`tree::read`). `tree_reorder` écrit les rangs de 1 à n
  (`folder.yml` créé conforme au besoin) ; ⋮⋮ se glisse ou se déplace par ↑ ↓, et un dépôt sur le
  milieu d'un sous-dossier l'y range (`tree_move`).
- Menu ⋯ d'un dossier selon 4.1-a (« Dans le dossier « … » », Ctrl+N et Ctrl+Maj+N sur la ligne,
  « Dupliquer un test… », « Déplacer vers… » par la fenêtre de la sélection) ; ▶ et « + » au survol.

## Copier et déplacer

Référence : écrans 4.1-f, 4.1-g (lot J), puis `docs/plan-creer-en-glissant.md` (cas CG1 à CG7,
règles R1 à R8), écrans 3.2-c à 3.2-c ter, 4.2-a bis et 4.3-b ter.

- Le cœur décide (`tree/transfer.rs`) : destinations (`targets` : opérations de même méthode,
  dossiers, tests et leurs étapes ; `operation_targets` pour une opération sans requête), « Ce qui
  change » (`preview` : place, lien au contrat, authentification héritée, variables inconnues, ce
  qui suit) et écriture (`transfer`). Tout le fichier suit (`file::copy_as`), options SOAP et
  WebSocket du manifeste comprises (`flow::store`) ; seuls le lien au contrat et `seq` changent :
  hors d'une opération le lien est retiré (une étape n'est jamais liée), dans un test les étapes
  sont renumérotées de 1 à n. Copier à côté de l'original nomme « (copie) » ; un autre projet est
  une destination comme une autre.
- Place dans un test : `Target::Place` (`start`, `link`, `end`, `free` de `flow::edit::Placement`)
  ou `Target::Step` (rang), toujours comptée sur les étapes du schéma, toutes natures comprises
  (R2) ; `flow/edit.rs` y insère l'étape, ou y déplace la sienne sans la recréer (`move_step`, R4).
  Une utilisation de template n'est jamais une destination : le cœur la refuse (R6).
- `tree::undo::Undo` (partagé avec le rangement des essais) garde chaque fichier touché ;
  `transfer_undo` l'applique (20 transferts gardés). `Undo::seal` retient ce que l'action a
  laissé : un fichier modifié depuis garde sa modification et ne reprend que son nom, son rang et
  son lien (R5). Commandes `transfer_*` dans `commands/transfer.rs` ; un déplacement fait suivre
  ou ferme les onglets.
- **Un endpoint déposé dans le référentiel est copié**, il reste sous son contrat (R1) ; une
  requête du référentiel se déplace (Ctrl copie). `lib/requestDrag.ts` le dit au survol
  (`stepDropMode`, types `ENDPOINT_DRAG` et `OPERATION_DRAG`) ; une opération sans requête en
  reçoit une d'abord (CG5). Tout dépôt d'une requête comme étape passe par `transfer.drop`, qui
  recharge le schéma, choisit l'étape (`flows.receive`) et propose « Annuler » ; Ctrl+Z vaut aussi
  dans l'onglet du test. Couper-coller et « Copier ou déplacer… » restent au choix de l'utilisateur.
- Sans glisser (R8) : « Ajouter à un test ▸ » (`useAddToTest`), première entrée du menu ⋯ d'un
  endpoint, d'une opération, d'une requête liée et de l'éditeur : « Nouveau test… », les tests
  ouverts puis les autres (huit au plus), « Autre test… » (`AddToTestDialog.vue`).
- Interface : `CopyMoveDialog.vue` (dans `SharedDialogs`, ouvert par « Copier ou déplacer… » du
  menu ⋯ d'une requête), store `transfer` (dialogue, presse-papiers, dernier transfert). Dans la
  barre latérale : Ctrl+C / Ctrl+X sur une requête, Ctrl+V sur un dossier, un test, une étape
  (juste après) ou une opération, Ctrl+Z ; glisser déplace, Ctrl+glisser copie (Option sous macOS)
  (`lib/requestDrag.ts`). Avant un transfert, les brouillons sont enregistrés et les requêtes
  ouvertes du dossier relues (`workbench.reloadIn`).
- Un dossier, un test ou un template se glisse aussi (`FOLDER_DRAG`, `tree/folder_transfer.rs`,
  commande `transfer_folder`, `useFolderDrop`) : sur un dossier ou l'en-tête « Référentiel de
  tests » d'un projet ouvert (le sien ou un autre ; glisser déplace, Ctrl+glisser copie), ou sur
  la section « Templates » (le test en devient un template : déplacé, il est remplacé par une
  utilisation). Un template déposé dans le référentiel devient une utilisation (même projet,
  glisser) ou une copie indépendante, sans jamais quitter sa place. Le schéma et les Avant /
  Après suivent (`flow::store::copy_into`) ; le cœur signale ce qui manque dans l'autre projet
  (`notes` : variables, test appelé, template, contrat retiré), copie le jeu de données lié
  absent, et tout se rattrape par « Annuler » (`transfer_undo` : fichiers en octets, dossiers
  vides, entrées du manifeste sous les chemins touchés seulement, onglets et statuts à l'envers).
  Une utilisation de template n'est jamais une destination ; un jeu de données ou un contrat
  nommé hors du projet (`../`) n'est ni lu ni écrit ; les liens symboliques en boucle sont
  ignorés (`batch::walk`). Au clavier : « Copier ou déplacer vers… » du menu ⋯ d'un dossier ou
  d'un test, « Copier vers… » d'un template (`FolderTransferDialog.vue`). Avant le transfert,
  le schéma modifié d'un test touché est enregistré (`flows.saveTouching`).
- Le menu ⋯ d'un endpoint porte aussi « Transférer vers les templates… »
  (`TemplateTransferDialog.vue`) ; `TestTransferDialog.vue` ne sert qu'aux essais (« Ranger ▾ »).

## Mises à jour

Référence : écran 1.6-g, lot L allégé (vérification) puis `docs/plan-mvp-l-mises-a-jour.md`
(installation : cas MJ1 à MJ7, règles R1 à R9 ; décision Q1 du plan d'ensemble).

- `src-tauri/src/updates.rs` (pur) : version la plus récente du canal (`pick`, stable ou
  préversions, brouillons ignorés), échéance d'une vérification automatique (`due` : au démarrage,
  puis au plus une fois par jour), points des notes (`highlights`), adresse du manifeste
  `latest.json` de la release (`Release.manifest`, jamais envoyée à l'interface), contrôle du
  manifeste (`check_manifest` : version de la release), état `InstallState`, pas de la
  progression (`progress_due`), messages du plugin (`install_message`) ; préférences du poste dans
  `updates.json` (dossier de données, écriture atomique). La liste vient de l'API des releases
  GitHub, lue par `network::Network` (proxy et autorités du poste).
- Installable (R1) : la release porte `latest.json`, `plugins.updater.pubkey` de `tauri.conf.json`
  n'est pas vide, et le poste est installé par NSIS (Windows) ou lancé en AppImage (Linux). Sinon,
  « Voir la version » ouvre la page de la release.
- Arnod télécharge le manifeste et le paquet par `Network::download` (proxy, autorités internes,
  200 Mo au plus, annulation par `http::Cancel`) ; `tauri-plugin-updater` ne fait que reprendre le
  manifeste (`Updater::restore_update`), vérifier la signature minisign avec la clé embarquée
  (`Update::verify`, `requireSignedVersion`) et installer (`Update::install` : NSIS passif
  `currentUser`, AppImage remplacée). Un paquet refusé n'est jamais gardé ni lancé.
- État de la session dans `commands::updates::UpdatesState` (version trouvée, état, paquet vérifié,
  annulation), diffusé par `arnod://mise-a-jour` (`UpdatesView`). Commandes `updates_load`,
  `updates_save`, `updates_check` (`automatic` : seulement si c'est dû), `updates_open` (page d'une
  release du dépôt seulement), `updates_download`, `updates_cancel`, `updates_install` (`now` :
  installe et relance Arnod sans répondre ; sinon à la sortie d'Arnod, `install_on_exit` appelé
  sur `RunEvent::Exit` dans `lib.rs`).
- Interface : section « Mises à jour » des préférences (`UpdatesSection.vue`, store `updates`,
  abonné dans chaque fenêtre) ; au démarrage, la fenêtre principale appelle `checkAtStartup` : une
  version plus récente s'annonce par une notification « Installer » (ou « Voir »), puis « Arnod X
  est prête » avec « Redémarrer maintenant ». Avant d'installer, la fenêtre enregistre ses
  contrats et requêtes ; un brouillon non enregistré arrête l'installation (R6). Le bac à sable e2e
  coupe la vérification automatique.
- Publication : un tag est construit avec la clé privée (secrets `TAURI_SIGNING_PRIVATE_KEY` et
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, configuration `src-tauri/tauri.updater.conf.json`) ;
  `scripts/updater-manifest.mjs` écrit `latest.json` (signature de la version du tag exigée) et la
  release le reçoit ; un tag avec suffixe (`-beta.1`) publie une préversion.

## Vocabulaire et finitions

Référence : lot K, écrans 1.2-a ter, 4.2-c, 5.1-b bis et 5.1-c.

- Vocabulaire de l'interface selon 0.2 : « test », « étape », « assertion » (« + Assertion »,
  « Retirer l'assertion », onglet « Assertions »). « Vérification » reste pour le certificat TLS et
  les mises à jour. Un texte d'interface nouveau suit ces mots.
- Menu « + » d'un projet ou du référentiel : « Nouveau test » (Ctrl+N), « Requête libre »,
  « Nouveau dossier » (Ctrl+Maj+N) ; un projet vide propose « + Nouveau test ».
- Secret en clair (4.2-c) : `input::secret::clear_secrets` (pur) repère le jeton, le mot de passe,
  la clé d'API ou le secret client OAuth 2 qui n'est pas une référence `{{…}}` (Basic, NTLM et
  WS-Security compris : une nouvelle authentification s'y ajoute avec son test) et propose un nom
  libre ; `RequestInput.secrets` le porte. Tant que l'utilisateur n'a pas choisi,
  `Editor.secretHold` suspend l'enregistrement (`workbench.holdSecret`) ; `SecretNotice.vue`
  range la valeur au coffre (variable locale secrète déclarée dans l'environnement actif) ou la
  laisse dans la requête (`input.keepSecrets`).
- Chronologie (5.1-c) : `network::phases` chronomètre le DNS (résolveur `TimedResolver`) et la
  connexion (couche `TimedConnectLayer` autour du connecteur de reqwest, crates `tower-layer` et
  `tower-service`) dans une variable locale à la tâche de l'envoi ; `http::Timeline` (DNS,
  connexion et TLS, attente du serveur, réception) va dans `HttpResponse.timeline`, montrée par
  « Chronologie » sous le « ⋯ » de la réponse (`TimelinePanel.vue`). Une connexion reprise du pool n'a ni DNS ni connexion.
  Pendant l'envoi, un observateur (`phases::observed`) diffuse l'avancement par `arnod://envoi`
  (`SendProgress`) : la chronologie se remplit en direct dans « Réponse » (5.1-a). Un échec réseau
  garde la requête préparée (`NetworkFailure.sent`), montrée par « Envoyé » (5.1-i).

## Sélection multiple

Référence : écran 4.1-a quater.

- Le cœur applique l'action d'un coup (`tree/batch.rs`, `tree_batch`) : déplacer vers un dossier,
  dupliquer (« (copie) » pour un dossier), mettre à la corbeille ; un élément sous un dossier choisi
  n'est pris qu'une fois (`normalize`), un échec remet ce qui a été fait. « Annuler »
  (`tree_batch_undo`) reprend `tree::undo::Undo` ; `run_selection` lance un run des requêtes
  choisies et de tout le contenu des dossiers choisis (`batch::playable` : un test sans aucune
  requête et l'utilisation d'un template compris).
- Interface : store `selection` (propre à la fenêtre, un seul projet), `TreeRow` (Ctrl+clic,
  Maj+clic dans l'ordre affiché, Ctrl+Espace ou Maj+Espace au clavier), `SelectionBar.vue` (monté
  par `SharedDialogs`, Échap vide la sélection) ; une notification se pose au-dessus d'elle
  (`ToastHost`, `raised`).

## Gestes

Référence : `docs/plan-gestes.md` (cas GE1 à GE7, règles G2 à G12 des Human Interface Guidelines).

- Clic droit d'une ligne de la barre latérale : `@contextmenu="openContextMenu"` et
  `data-context-row` sur la ligne, `data-context-menu` sur son ⋯ (`lib/contextMenu.ts`) ; le même
  menu qu'au clic sur ⋯ ou à Maj+F10. Une nouvelle ligne avec un menu ⋯ fait de même.
- Un dépôt impossible se refuse au survol (pas de `preventDefault` dans `dragover`) : l'élément
  glissé depuis la fenêtre se lit par `currentDrag()` / `currentSelectionDrag()`
  (`lib/requestDrag.ts`) ; un refus vu seulement au lâcher est notifié.
- Touches selon la plateforme (`lib/platform.ts`) : `dropMode` (Ctrl, Option sous macOS) et
  `isToggleClick` (Ctrl, Cmd sous macOS) ; ne comparez pas `ctrlKey` vous-même pour ces gestes.
- Une sélection multiple se glisse d'un coup (`SELECTION_DRAG`, déplacée par `selection.apply`) ;
  le schéma d'un test zoome à Ctrl+molette et au pincement (`zoomFromWheel`) ; Échap annule le
  glisser d'un `SplitHandle`.

## Glisser partout

Référence : `docs/plan-glisser-partout.md` (cas GP1 à GP8, règles R1 à R10), écrans 2.3-a, 2.3-c,
4.1-a quinquies, 4.7-a ter, 6.2-c bis et 6.3-e bis.

- Un dépôt ajoute, il ne retire rien, et le pointeur montre une copie (R1). Ce qui ne changerait rien
  se refuse au survol (R2). Tout s'annule par la notification, fichiers remis à l'octet (R3), et chaque
  glissé a son entrée de menu (R8) : un nouveau glissé respecte les quatre.
- Fichier de l'explorateur (GP1, GP2) : `useFileDrop`, monté une fois par fenêtre par `FileDropLayer`,
  empêche la fenêtre de l'ouvrir à la place d'Arnod (R4) et montre un seul cadre. Ce qui le reçoit
  porte `data-file-target` (l'identifiant d'un projet, vide pour en créer un, `IMPORT_TARGET`) ;
  ailleurs, `data-file-default`, l'onglet affiché (R7). Un endroit qui prend lui-même des fichiers
  (corps, « Données ») appelle `takeFiles` dans son `dragover` : il passe devant.
- Le cœur reconnaît le contenu (`import/dropped.rs`, `import_dropped`) : la fenêtre ne donne pas
  l'adresse d'un fichier déposé. Un contrat s'ajoute aussitôt ; une collection est rangée dans une copie
  de travail (`<données>/depots/<uuid>/`) que montre « Importer », effacée ensuite (`import_forget`, et
  `sweep` au démarrage). Un refus nomme le fichier, jamais la copie, et dit quoi faire.
- Tests et dossiers vers la recette (GP3, GP4) : `useRecetteDrop`, sur toute ligne ou page d'une
  exigence, d'un critère, d'une campagne ou d'un plan (`RecetteTarget`). `recette_drop_refusals` se lit
  une fois par glissé ; `recette_requirement_cover` garde les autres liens d'un test ;
  `recette_selection_add` suit un dossier en entier, à la place de ce qu'il contient.
- Test ou template vers les étapes d'un test ouvert (GP5) : `useStepDrop`, `flow_add_call` ; l'étape le
  joue, il reste à sa place. Un test ne se joue pas lui-même.
- S'arrêter 0,7 s sur ce qui est replié, ou sur un onglet, l'ouvre pendant un glissé (`useSpringOpen`,
  R9) : l'élément porte `v-spring` avec ce qui le déplie, `null` s'il est ouvert ; jamais une action.
- Une seule marque de survol par fenêtre (`useDragMark`). La fin d'un glissé se lit par `onDragEnd`
  (`lib/dragEnd.ts`) : l'élément saisi a pu quitter la page, son `dragend` n'arrive alors pas.
- Sans glisser (GP8) : `useAddToCampaign` (menu d'un test, d'un dossier, de leur page, barre de la
  sélection) et « Couvrir une exigence… » (`requirements.startCover`), dans un projet qui montre ses
  campagnes ou ses exigences ; ce qui ne changerait rien est grisé, avec sa raison.
- Tests : `tests/fileDrag.ts` dépose fichiers et dossiers ; dans un navigateur, de vrais fichiers se
  glissent par `Input.dispatchDragEvent` de DevTools.

## Ergonomie et clavier

Référence : `docs/plan-qualite-mvp.md`, lot J (T29 à T31 : ER1, ER2, ER5 à ER8, IN7, IN8, AC2 à
AC4, AC7, AC8 ; décision Q5).

- Toute suppression se rattrape par « Annuler » dans sa notification : requête, dossier ou test
  par `tree_batch` (une sélection d'un élément, `workbench.remove`), contrat par
  `contract_delete_undo`, environnement par `environment_delete_undo` (fichiers, place dans la
  chaîne, valeurs locales et secrets, gardés en mémoire seulement). Les annulations d'un domaine
  vivent dans un `tree::undo::UndoBook` (20 au plus, un jeton ne sert qu'une fois).
- Une notification d'erreur reste jusqu'à sa fermeture (✕) ; l'action d'une notification rend sa
  promesse à `runAction`, qui notifie son échec.
- Un bouton branché sur une action asynchrone du store passe par `useGuard()` : un refus du cœur
  est notifié, jamais muet. Une erreur d'envoi propose son action (`ResponsePanel`).
- « + Nouvel environnement » ouvre `NewEnvironmentDialog` (3.3-b, AM34) ; le cœur crée et range
  l'environnement (`environment_create` : variables partagées et noms des locales repris, jamais
  les valeurs locales ni les secrets, `baseUrl`, place dans la chaîne).
- Environnements et réglages du projet s'enregistrent seuls (`useAutosave`, `SaveState`) : fermer,
  Échap ou changer d'élément enregistre d'abord ce qui attend ; un échec garde la fenêtre ouverte.
- Environnements (3.3-a, AM43) : une page en onglet (contenu `environments`, `EnvironmentsTab`,
  ouverte par `workbench.openEnvironments`, Ctrl+Maj+E, la pastille, « Environnements… ») ; un
  seul tableau Variable, Valeur, Portée (partagée : dans le projet ; locale : valeur au coffre,
  sauf une valeur déjà en clair sur le poste) ; ⋮⋮ réordonne la chaîne (glisser, ↑ ↓) ;
  « Copier depuis un autre projet… » (`environment_copy`, sans valeurs locales ni secrets) ;
  « Utilisation » : dernier run de l'environnement (`environment_usage`). L'actif est marqué,
  « Utiliser » sur les autres, un seul « + Nouvel environnement » au bout de la liste. « Couleur »,
  « + Certificat client… » et « Supprimer » sont sous le « ⋯ » de l'environnement choisi, « Copier
  depuis un autre projet… » sous celui de la page.
- Une variable ajoutée (« + Variable », action principale de la page ; sous son « ▾ », « + Variable
  locale » à valeur masquée ; curseur dans le nom) reste hors du brouillon tant que son nom et sa portée ne sont pas fixés : rien n'est écrit
  avant (défaut 1 de l'étude des parcours). La portée proposée vient du cœur
  (`environment::proposed_scope`, commande `variable_scope` : locale pour un nom de secret). Même
  règle pour « Ajouter » d'une variable inconnue de l'éditeur (`UnknownVariables.vue` : valeur et
  portée saisies sur place, écrites dans l'environnement actif). « Utiliser maintenant » de
  « Nouvel environnement » est coché par défaut, jamais suivi pour un environnement protégé
  (`environment::selected_on_create`).
- Ajouter une ligne : une ligne prête au bout d'un tableau de paires (`useReadyRow`), ailleurs un
  `BaseButton` « + Nom » ; la retirer : `RowRemoveButton` (×, 24 px).
- Arbre du référentiel (T25, AC1) : un seul arrêt de tabulation (`TREE_TAB_STOP`, fourni par
  `TreePanel` : dernière ligne focalisée, sinon celle de l'onglet actif, sinon la première) ;
  haut, bas, Début, Fin dans `lib/treeKeyboard.ts` ; Droite, Gauche, F2, Suppr, Maj+F10 et la
  touche Menu dans `TreeRow`. ⋯ est hors de l'ordre de tabulation et ne paraît qu'au survol ou au
  focus. Un nom coupé a son infobulle (`v-title-if-cut`, `lib/truncate.ts`, DE5) ; la ligne d'une
  opération est nommée par son texte visible, puis ses marques (AC9).
- Toute liste d'onglets (`role="tablist"`) prend `onTablistKeydown` (`lib/tablist.ts`) et un
  `tabindex` itinérant (0 sur l'onglet choisi, -1 sinon). Toute cible fait 24 × 24 px au moins.
- Focus : `BaseDialog` rend le focus à l'élément qui l'avait à l'ouverture ; `useFocusRescue`
  (monté par `AppShell`) le pose sur l'onglet actif quand une vue ou un onglet nouveau l'a laissé
  sur `body`. Zoom au clavier (Ctrl+molette, Ctrl+=, Ctrl+-) et `prefers-reduced-motion` suivis.

## Brouillons, sortie et instance unique

Référence : `docs/plan-qualite-mvp.md`, lot C (T9 à T12 : IN2 à IN6, IN9, ES8 ; règles R6, R11 ;
décision Q1).

- `workbench.save` rend son issue (`SaveOutcome` : `saved`, `held` pour un conflit, un fichier
  supprimé ou un secret en attente, `failed`) ; `saveAll` rend les requêtes non enregistrées.
  Fermer, détacher, rattacher, déplacer, quitter ou installer passe par `useDrafts`
  (`saveRequest`, `saveContract`, `saveAll`, `reattach`) : un brouillon non enregistré arrête
  l'action et la notification dit pourquoi (`workbench.unsavedReason`). Ne lâchez jamais un
  brouillon sans passer par là.
- Sortie d'Arnod (fenêtre principale fermée, Fichier › Quitter) : `windows::request_quit` émet
  `arnod://quitter` à toutes les fenêtres, chacune enregistre et répond par `window_quit_ready`
  (`quit::QuitGate`, pur) ; un refus garde Arnod ouvert, une fenêtre muette ne le retient pas
  plus de 10 s. N'appelez pas `app.exit` pour quitter : passez par `request_quit`.
- `arnod://projet` porte `renamed` et `removed` (`windows::paths_changed`) : une commande qui
  renomme, déplace ou retire une requête les remplit, et les éditeurs des autres fenêtres suivent
  ou sont oubliés. Les éditeurs qu'aucun onglet ne montre plus sont libérés (`pruneEditors`).
  Une relecture garde une frappe faite pendant l'appel ; le choix « Laisser dans le test » vaut
  pour la session.
- Instance unique (`instance.rs`) : verrou du système sur `arnod.lock` dans le dossier de
  données, tenu jusqu'à la sortie. Une seconde instance attend 5 s (relance après une mise à
  jour), puis ne charge rien, ferme sa fenêtre cachée, le dit par un message natif et s'arrête.

## Impeccable

Référence : `docs/audit-impeccable-2026-11.md` (constats DI1 à DI7) et `docs/plan-qualite-mvp.md`
(T36, Q12).

- Skill de design du dépôt (`.claude/skills/impeccable/`, version épinglée, installée par
  `npx impeccable install --providers=claude --project --no-hooks`) : ni crochet ni mode `live`.
  Elle lit `PRODUCT.md` (écrit à la main, sans choix visuel) et `DESIGN.md` (généré par
  `scripts/design-system.mjs` depuis `src/styles.css`, jamais modifié à la main). Mode d'Arnod :
  Operate ; `bolder`, `delight` et `overdrive` ne servent pas.
- Détecteur : `scripts/impeccable-detect.mjs` dans `npm run check` et la CI. Un constat se corrige,
  ou son exception se déclare à côté de la valeur (`/* impeccable-disable-line <règle>: raison */`) ;
  une exception qui ne sert plus fait échouer. Le passage sur l'aperçu rendu
  (`scripts/impeccable-apercu.mjs`, deux thèmes) se relance à chaque lot qui touche l'interface.
- Une notification prend les jetons `--color-toast-*` ; la barre de la sélection multiple est
  inversée (fond `--color-text`, « Supprimer » en `--color-danger-inverse`, Q2 du plan
  d'alignement) ; une sélection est un fond `--color-accent-soft`, jamais une barre sur le côté ;
  un texte estompé l'est par sa couleur, jamais par l'opacité.

## Apparence, raccourcis et historique

Référence : `docs/plan-v1.md` (version 1 : cas AP1 à AP4, RC1 à RC6, H1 à H5 ; règles R1 à R8, H1
à H6), écrans 1.6-f, 1.6-f bis et 5.1-c bis.

- Préférences d'interface du poste dans `interface.json` (dossier de données, écriture atomique) :
  `src-tauri/src/interface.rs` (pur pour les règles) valide l'apparence (valeurs proposées
  seulement) et les raccourcis (`normalize`, `assign` : réservés, conflits par portée). Commandes
  `interface_*` ; chaque changement est appliqué aux fenêtres depuis Rust (thème de la fenêtre
  native, `set_zoom`, sans permission) et diffusé par `arnod://interface`.
- Thème forcé : `data-theme` sur la racine, posé par le store `interface` ;
  `:root[data-theme="dark"]` reprend chaque jeton du thème sombre du système (vérifié par
  `tests/theme.spec.ts`) : un nouveau jeton sombre s'écrit dans les deux blocs. Police des
  éditeurs : `var(--editor-font)` et `var(--editor-font-size)` (corps, contrats, envoyé,
  historique).
- Raccourcis : un composant ne compare jamais `ctrlKey` et une touche lui-même pour une action
  de la liste ; il demande `useInterfaceStore().matches(event, "<action>")`. Une action nouvelle
  s'ajoute à `interface::ACTIONS` et à `DEFAULT_SHORTCUTS` (`src/lib/shortcuts.ts`, comparés par un
  test Rust). Ctrl+Tab et Ctrl+0…9 sont fixes.
- Historique : `request_send` garde chaque réponse reçue (`history::record`, 20 par requête, corps
  coupé à 256 Ko) dans `projects/<id>/history/<chemin encodé>.json`, jamais dans le projet ;
  `Workbench::rename_status` et `remove_status` le font suivre. Le cœur compare chaque envoi au
  précédent (`changes`) et donne les différences (`history_diff`) ; « Effacer » se rattrape par
  `history_restore`. Interface : `HistoryPanel.vue` (« Historique », sous le « ⋯ » de la réponse),
  store `history`.

## Recherche

Référence : `docs/plan-v2.md`, lot A (cas RH1 à RH6, règles R1 à R3), écrans 1.5-a et 1.5-b.

- Le cœur cherche (`src-tauri/core/src/search/`, pur) : par nom (mots dans le libellé ou l'adresse,
  sans casse ni accents, `#étiquette`, méthode en capitales) ou par adresse (`POST /orders`,
  modèle `{id}`, URL complète : un segment variable du contrat vaut tout segment, un segment
  variable saisi ne vaut qu'un segment variable) ; groupes et rangs stables, 8 par groupe.
- `search_query` (`commands/search.rs`) lit les projets du workspace (tous pour « Tous les
  projets ») à l'ouverture de la palette (`refresh`) et les garde (`SearchCache`) ; les
  frappes suivantes ne relisent rien.
- Interface : `SearchPalette.vue` (montée par `AppShell`, motif combobox, Entrée, Ctrl+Entrée
  dans une autre zone, Échap rend le focus), store `search` (150 ms après la dernière frappe, une
  réponse dépassée est ignorée) ; raccourci « Rechercher » (Ctrl+K) des raccourcis modifiables. Une
  opération sans requête (`SearchHit.operation`, sa clé) ouvre la page de son contrat sur elle.
- Portée changée dans la palette (Tab ou clic : workspace affiché ou tous les projets,
  `search.allProjects`) sans changer de workspace. Après « > », des commandes
  (`lib/paletteCommands.ts`, liste déclarative et pure) : exécuter le test ou le dossier de
  l'onglet actif, changer d'environnement, gérer les environnements, nouveau projet, importer ;
  chacune passe par une action existante des stores.

## Étiquettes partagées

Référence : `docs/plan-v2.md`, lot B (cas ET1 à ET4, règle R4), écran 4.9-b.

- Un dossier porte des étiquettes (`info.tags` de son `folder.yml`, `TreeNode::Folder.tags`,
  écrites par `tree_set_folder_tags`, `folder.yml` créé conforme au besoin) ; elles valent pour
  tout ce qu'il contient. `tree::read` donne à chaque requête ses étiquettes **effectives**
  (`TreeNode::Request.tags` : les siennes, puis celles des dossiers parents, sans doublon) : le
  filtre du référentiel, la recherche et les propositions de 4.9-a les prennent. Le fichier d'une
  requête ne garde que les siennes (`RequestDoc.tags`).
- Vue d'un dossier (`FolderTab.vue`) : ses étiquettes dans la barre (`TagsEditor` `quiet`, montré quand
  il en a ou par « Étiquettes… »), celles de chaque ligne, filtre par étiquettes sous « Filtrer ▾ »
  (`lib/tags.ts` : `hasTags`, `taggedTests`, comptages d'affichage) ; une ligne hors filtre est estompée par sa couleur (`--color-subtle`).

## Ligne de commande

Référence : `docs/plan-v2.md`, lot D (cas LC1 à LC6, règles R5 à R8, R16 ; décisions Q3, Q5),
écrans 5.3-a, 5.3-c et 4.9-d.

- `src-tauri/cli/` (crate `arnod-cli`) : `arnod run [CIBLE]` et ses options (`--env`,
  `--etiquette`, `--campagne`, `--parallele`, `--rapport`, `--rapports`, `--projet`, `--confirmer`), arguments
  lus à la main (`args.rs`, aide et erreurs en français), cible (`select.rs` : dossier, test, requête, étiquettes effectives ; la plus proche
  proposée), sortie (`output.rs`), run (`run.rs`). Même moteur que l'application : l'établi du
  cœur, en lecture seule (`Workbench::set_read_only` : ni statuts, ni dernier run, ni valeur
  gardée dans l'environnement ; `Network::read_prefs` sans cookies écrits) ; rien n'est écrit hors
  du dossier des rapports (R5). Le projet se lit sans écriture (`project.rs` : identifiant de
  `extensions.arnod`, un projet au format précédent est refusé).
- Variables (R6) : `ARNOD_VAR_<nom>` (`Workbench::set_overrides`, masquées sauf une variable
  partagée), puis `local.json` et le coffre du poste (`ARNOD_DONNEES` ou le dossier de données de
  l'application) ; une variable locale de l'environnement utilisée sans valeur arrête la commande
  avant tout envoi. Codes de sortie (R7) : 0, 1 (échec ou erreur), 2 (commande invalide).
- Rapports (`core/src/report/`, pur, R8) : un cas par test ou requête jouée seule
  (`report::cases`), JUnit au schéma d'Ant, Allure au modèle « TestResult » (schéma dans
  `report/allure-result.schema.json`, validé en test), HTML autonome sans script.
- Livraison (Q3, R16) : le binaire s'appelle `arnod-cli` dans `target/` (l'application y a déjà
  `arnod`). Windows : `bin\arnod.exe` de l'installeur (`tauri.cli.conf.json`, ajoutée au build
  de la CI ; crochet `windows/installer-hooks.nsh` : `bin` ajouté au PATH de l'utilisateur, retiré
  à la désinstallation, jamais un PATH tronqué). Linux : lié statiquement (cible
  `x86_64-unknown-linux-musl`, cœur sans la feature `coffre`), `arnod-linux-x86_64.tar.gz` joint
  à la release. `scripts/smoke-windows.ps1` vérifie `arnod --version` et le PATH.
- « Copier la commande » (LC6) : menu ⋯ d'un test ou d'un dossier, `cli_command` (règle dans
  `core/src/command/`, valeurs citées pour PowerShell ou sh), environnement actif.

## Synchronisation

Référence : `docs/plan-v2.md`, lots E et F (cas SY1 à SY8, CF1 à CF5, règles R9 à R15 ; décisions
Q1, Q2, Q6, Q8, Q10, Q11), écrans 7.1-a à 7.1-e.

- `src-tauri/core/src/sync/` (feature `sync` du cœur, absente de la ligne de commande) : libgit2
  par `git2` (`vendored-libgit2`, sans HTTPS ni SSH propres). Le transport « smart HTTP »
  (`transport.rs`) passe par `Network::raw` (proxy, autorités internes) sur le runtime du cœur ;
  le jeton du compte, au coffre (`arnod-git:<hôte>:<compte>`), part en en-tête `Authorization`,
  jamais dans `.git/config` (R9). Les opérations sont synchrones : une commande les lance sur un
  fil sans runtime (`commands::sync::detached`).
- Récupérer (`sync::pull`) : la fusion se calcule en mémoire, fichier par fichier, sur la version
  commune, la mienne (dossier de travail) et celle de l'équipe (`merge.rs`, bâtie sur
  `watch::conflict` : une requête élément par élément, « garder les deux » pour une ligne de
  liste ; tout autre fichier en entier, Q8). Un conflit attend dans `SyncBook` sans rien écrire
  (R13) ; réglé, les fichiers sont écrits comme toute écriture d'Arnod puis diffusés comme des
  fichiers modifiés (les onglets se rechargent), la branche avance (avance rapide, ou commit de
  fusion s'il y avait des envois en attente).
- Envoyer (`sync::send`) : les éléments choisis, avec un message, au nom du compte relié (Q11) ;
  un envoi refusé parce que l'équipe a avancé récupère puis renvoie, jamais de force (R11).
  « Mes modifications » se comparent à la version commune, jamais à celle de l'équipe.
- `describe.rs` (pur) décrit un fichier changé en élément partagé, en clair (R14) ; l'interface
  n'affiche jamais un chemin ni un commit. `sync.json` (poste, R10) garde compte, branche,
  dernière vérification, changements reçus (pastilles) et secrets remis « à plus tard » (R15).
- Interface : store `sync` (vérification au démarrage, toutes les 5 minutes et au retour sur la
  fenêtre, Q6 ; `arnod://synchro`), `components/sync/` : `StatusBar` (montée par `AppShell`, sa partie
  « équipe » seulement pour un projet partagé ; « Partager avec l'équipe… » est sous le « ⋯ » du projet
  et de son accueil),
  `SyncPanel` (7.1-b), `LinkDialog` (7.1-a), `ConflictDialog` (7.1-c), `MissingSecrets` (7.1-e),
  `TeamHistory` (« Équipe », sous le « ⋯ » de l'envoi, 7.1-d) ; pastilles dans `TreeRow` et `FolderTab`.
  Une récupération enregistre d'abord les brouillons (`useDrafts`). Barre d'état : sans rien à
  envoyer, un clic récupère, sinon il ouvre le panneau (`lib/sync.ts`, `statusAction` et
  `statusTitle`, purs). Conflit : rien de précoché, « N choix restants », et « Valider et envoyer »
  reprend un envoi arrêté par le conflit. « Renseigner » d'un secret manquant ouvre la page des
  environnements sur l'environnement nommé, curseur dans son premier secret vide
  (`workbench.openEnvironments(…, secret)`).
- Connexion par le navigateur (flux « device ») seulement si `ARNOD_GITHUB_CLIENT_ID` ou
  `ARNOD_GITLAB_CLIENT_ID` sont fournis à la construction (Q2) ; sinon, jeton personnel.

## Tests en schéma

Référence : `docs/plan-v4.md`, lots A à C (cas SC1 à SC10 ; règles R1 à R8), écrans 4.3-a à 4.3-e.

- Le schéma d'un test vit dans `extensions.arnod.tests.<chemin du test>` de `opencollection.yml`
  (`onFailure`, `steps` : identifiant, nom, nature, `next`) ; un test joué comme la liste de ses
  requêtes n'y est pas écrit (R1). `flow/reconcile.rs` le recolle au dossier à la lecture (R2) ;
  `flow/store.rs` le fait suivre aux renommages, déplacements et copies faits dans Arnod (R4 :
  `follow`, `copy`, appelés par `tree` et `tree_batch`).
- Natures fermées (`StepKind`) : requête, condition, boucle, attente, variable, script, test
  existant, template ; une étape SOAP est une étape requête (V5, Q3) ; IHM (V6), les natures du catalogue et l'étape manuelle (V7) s'y ajoutent (`Ui`, `Nature`,
  `Manual`). Une requête d'attente ou
  d'Avant / Après appartient à son étape (R14, `Extensions::owned_files`) : absente de
  l'arborescence, jamais jouée seule.
- Le cœur joue (`flow/engine.rs`, trait `Runner`, branché par `workbench/run.rs`) : une étape à la
  fois dans l'ordre des renvois, condition lue sur la dernière réponse ou `vars.nom` avec les
  opérateurs des assertions, limites `MAX_LOOP`, `MAX_ATTEMPTS`, `MAX_DEPTH`, `MAX_STEPS` (R7).
  `RunItem.stepId` relie une ligne du run à son étape ; `RunView.ends` donne la fin de chaque
  test (réussi, raison, étape) : le rapport et `arnod run` la prennent pour verdict.
  « Ignorer pour ce run » d'une étape qui avait arrêté le test retire cette fin : le test se lit
  alors sur ses lignes, les étapes suivantes restent « non jouées ».
- Édition par le cœur (`flow/edit.rs`) : `flow_add_step` (place `start`, `link`, `end` ou `free`,
  les liens sont reconnectés, R3), `flow_remove_step` (rend de quoi « Annuler »), `flow_save`
  (brouillon du store `flows`, enregistré par `useAutosave`). Page : liste (`StepList` : la ligne se
  glisse, Alt+↑ et Alt+↓ la déplacent) ou schéma (`FlowDiagram`, « Voir en schéma » du « ⋯ »,
  disposition par `lib/flowLayout.ts`) ; « + Étape » ajoute une requête, son « ▾ » une autre nature
  (`StepPicker`, combobox) ; « + » entre deux étapes ou sur un lien, dépôt depuis la palette ;
  « Annuler l'insertion » (Ctrl+Z) et « Supprimer » dans le « ⋯ » de l'étape
  (`useStepMenu`), « Si une étape échoue » (Arrêter le test, Continuer) dans celui du test.
- Requête ou endpoint de la barre latérale déposé dans l'onglet du test (CG1 à CG3) : `TestTab`
  lit la place sous le pointeur (`StepList.placeAt`, trait entre deux étapes) ou la reçoit du
  schéma (`FlowDiagram`, `receive` : le lien visé est mis en avant, le vide pose l'étape libre) ;
  un test sans étape montre une zone de dépôt. Un dépôt qui ne changerait rien se refuse au survol
  (`movedStep`, `linksToNext`).
- Une étape requête prend l'identifiant de son fichier (`request_id`) : un schéma linéaire n'est
  pas écrit, sa relecture redonne le même. Une variable sans nom, un test existant ou un template
  à choisir s'enregistrent « à configurer » ; l'étape échoue à l'exécution
  (`reconcile::incomplete`). Tant que l'adresse d'une étape requête n'est pas écrite, elle propose
  « Service » (contrats du projet) et « Opération » (`StepOperation`, `flow_step_operation` : la
  requête de l'opération, jamais liée au contrat). Les données disponibles à ce point
  (`FlowStepInfo.available`, aussi connues de `request_input` par `tree::extracted_before`) et
  l'étape suivante sont dans « Enchaînement » (`StepLinks` : « ⋯ » de l'envoi d'une requête, bas du
  panneau d'une autre nature). « Parcourir le catalogue… » de la palette ouvre le catalogue des
  étapes.

## Scripts

Référence : `docs/plan-v4.md`, lot C (cas JS1 à JS3 ; règles R9, R10), écran 4.3-g.

- `src-tauri/core/src/script/` : QuickJS (crate `rquickjs`) sans module, sans disque ni réseau ;
  `TIMEOUT` 2 s (gestionnaire d'interruption) et `MEMORY_LIMIT` 32 Mo. Les données entrent en
  JSON (`__input`) et ressortent par `__output()` : `prelude.js` (`vars`, `vars.set`, `response`,
  `assert`, `console`), puis `bruno.js` pour un script Bruno (`bru`, `req`, `res`, `test`,
  `expect`, messages en français). Un script tourne sur `spawn_blocking`, jamais sur le fil du
  runtime.
- Étape script : `script::run_step` ; une exception ou un `assert` faux fait échouer l'étape, les
  variables posées passent aux étapes suivantes. Scripts Bruno gardés à l'import
  (`runtime.scripts`, `request.scripts` des dossiers et de la racine, `Request.inherited.scripts`) :
  `script::run_bruno` avant la requête (racine, dossiers, requête), puis après la réponse et en
  `tests` (requête, dossiers, racine) ; un `test(…)` devient une assertion du résultat.

## Jeux de données

Référence : `docs/plan-v4.md`, lot D (cas JD1 à JD7 ; règles R11, R12), écrans 4.7-a à 4.7-b bis.

- Un jeu de données est un CSV du projet lié à la requête par l'étiquette `data:<fichier>`
  (tableau modifiable, rangé dans `données/`, dossier réservé comme `contracts/`) ou
  `data-file:<fichier>` (relu à chaque envoi, jamais écrit). `dataset/` lit et écrit le CSV à la
  main (séparateur `,`, `;` ou tabulation reconnu, `MAX_CASES`). Un classeur (`.xlsx`, `.xlsm`,
  `.xls`, `.ods`, 4.7-a bis) est lu par `calamine`, sa première feuille seulement
  (`dataset::workbook_rows`) : choisi par « Fichier », il est rangé tel quel dans `données/`,
  toujours en `data-file:`, et se copie octet pour octet (`dataset::write_bytes`). Déposé sur
  « Données » (4.7-a ter), un fichier suit le même chemin (`dataset::receive`, `data_drop`) ; choisi ou
  déposé, « Annuler » remet le jeu d'avant.
- Envoi : `request_send_cases` joue la requête une fois par cas (valeurs du cas en tête des
  variables, R15) ; le run la compte pour une ligne (`RunItem.cases`). Les colonnes du tableau
  sont des variables connues de `request_input`. Une étape d'un test ne lit
  jamais de jeu de données : une boucle répète.
- Interface : « Données », sous le « ⋯ » de l'envoi (`DataEditor.vue`, store `datasets`, `data_*`),
  coller depuis un tableur, cas choisi et requête du cas (`data_case`, montrée à la place de la
  réponse tant que les cas ne sont pas envoyés : `CaseView.vue`) ; `CasesBar.vue` en tête de la
  réponse ; « Voir les N cas » dans `RunPanel`.

## Avant / Après et propriétés

Référence : `docs/plan-v4.md`, lot E (cas AV1 à AV4, PR1, PR2 ; règles R13 à R15), écrans 4.7-c,
4.7-c bis et 4.8-a.

- Avant / Après d'un dossier : `extensions.arnod.folders.<chemin>` (`beforeAll`, `beforeEach`,
  `afterEach`, `afterAll`), des étapes comme celles d'un test. Le run les groupe (R13) : « Avant le
  dossier » une fois avant ses tests directs (en échec : tests « non joués », comptés en échec),
  « Avant / Après chaque test » autour de chacun, « Après » joué même après un échec ;
  `RunItem.hook` et `RunItem.folder` les désignent. Commandes `hooks_*`, `FolderHooks.vue`. Une
  modification passe par `flows.editHook` : montrée aussitôt, enregistrée à son tour (un appel à la
  fois par dossier) et remise sur toute réponse qui ne la connaît pas encore ; n'écrivez jamais
  d'après la dernière réponse du cœur.
- Propriétés : `request.variables` du `folder.yml` (`folder_properties`, `folder_set_properties`,
  `FolderProperties.vue`), avec leur origine (ici, dossier parent, projet, environnement). Ordre à
  l'envoi (R15) : cas, variables d'exécution, valeurs du template, propriétés du plus proche au
  plus lointain, environnement, collection.

## Templates

Référence : `docs/plan-v4.md`, lots F et G (cas TP1 à TP6, PL1, PL2 ; règles R16 à R21), écrans
4.8-a à 4.8-d, 3.2-d et 1.2-d bis.

- Un template est un dossier sous `templates/` (réservé) marqué `arnod:template`, ses paramètres
  sont les `request.variables` de son `folder.yml` (sans défaut : obligatoire) ; une utilisation est
  un dossier marqué `template:<chemin>` dont les `request.variables` sont les valeurs. Le cœur la
  joue avec le contenu du template (`template::effective_values`), jamais une copie.
- `template_create` : paramètres proposés par `template_candidates` (variables lues par les tests,
  propriétés cochées, environnement non coché), dossier remplacé par une utilisation ou gardé ;
  `template_from_request` (3.2-d, « Transférer vers les templates… » du menu ⋯ d'un endpoint) fait
  des valeurs écrites en dur (`template_literals`) des paramètres.
- Interface : `TemplatesSection`, `TemplateTab` (paramètres, contenu, utilisations), `InstanceTab`
  (valeurs seulement), `CreateTemplateDialog` ; `FolderTab` montre l'un ou l'autre selon le chemin.
- « Plus » (`MoreSections.vue`, R21) : les sections masquées du projet avec « Afficher »
  (`sections_show`, `local.json` du poste) ; une section s'affiche seule à sa première
  utilisation. Elle range Templates, Mocks, Produits et versions, Exigences, Campagnes et
  Anomalies (`MORE_SECTIONS`).

## Envoi de fichiers

Référence : `docs/plan-v3.md`, lot B (cas FI1 à FI5, règles R1 à R4), écran 4.5-b.

- Corps `multipart-form` (`BodyKind::Multipart`, `BodyVariant.parts` : `FormPart` texte ou fichier)
  et `file` (`BodyKind::File`, une variante par fichier : `BodyVariant.file`, `content_type`) lus
  et écrits par `opencollection/request.rs` ; une valeur en liste donne une partie par fichier.
- Un chemin de fichier est relatif à la racine du projet ; `fichiers/` est réservé
  (`request::upload::FILES_DIR`, dans `tree::RESERVED_DIRS`). Un fichier choisi hors du projet est
  copié dans `fichiers/` (`upload::import`, « (2) » si le nom est pris par un autre contenu), un
  fichier glissé y est écrit (`upload::store`).
- `resolve::prepare` résout les parties en `Prepared.upload` (frontière `----arnod…` tirée) ;
  `Prepared::load_upload(root)` lit les fichiers juste avant l'envoi (dans `Workbench::exchange`) :
  `Prepared.bytes` part, `Prepared.body` montre les parties, chaque fichier remplacé par sa taille
  (« Envoyé »). Un fichier introuvable arrête l'envoi avant tout octet parti. cURL écrit `-F` et
  `--form-string`, ou `--data-binary @`.
- Commandes `body_file_pick` (sélecteur natif), `body_file_drop` (contenu glissé, 50 Mo au plus),
  `body_files` (taille, absent, hors du projet : `BodyFile`) ; store `uploads`. Interface :
  `BodyEditor` (types « Formulaire multipart » et « Fichier », éditeur sous une clé par type),
  `MultipartEditor`, `BodyFileCell`.

## GraphQL

Référence : `docs/plan-v3.md`, lot A (cas GQ1 à GQ5, règles R5, R6), écran 4.5-a.

- Une requête GraphQL est une requête du projet (`Request.protocol` `graphql`, `Request.graphql` :
  requête et variables en texte JSON), lue et écrite en `info.type: graphql` par
  `opencollection/request.rs` (une liste de variantes garde les autres, seule la choisie change),
  validée contre `GraphQLRequest` du schéma (`schema.rs` choisit d'après `info.type`). Créée par
  `tree::create_request_as` (« Requête GraphQL » du menu « + ») avec l'assertion `body.errors`
  « n'existe pas » (`Request::graphql`).
- Envoi (R5) : `resolve::graphql_payload` écrit `{query, variables}` en `POST`,
  `Content-Type: application/json` ; des variables qui ne sont pas un objet JSON arrêtent l'envoi.
- Schéma (R6) : `core/src/graphql/` (pur sauf `save` / `load`) résume la réponse d'introspection
  (`summarize`, refus expliqué) et propose champs et arguments au curseur (`suggest`, en
  caractères, rien dans une chaîne). Commandes `graphql_introspect` (même adresse, en-têtes et
  authentification, sans assertion ni script), `graphql_schema`, `graphql_suggest` ; le schéma est
  gardé sous `projects/<id>/graphql/`, par adresse écrite, jamais dans le projet.
- Interface : onglets Requête (requête puis variables), En-têtes, Auth (`editorTabs`, `protocol`),
  marque `GQL` à la place de la méthode (éditeur et onglet), `GraphqlEditor.vue` (motif combobox,
  Ctrl+Espace), store `graphql`.

## WebSocket

Référence : `docs/plan-v3.md`, lot C (cas WS1 à WS4, règles R7, R8 ; décision Q3), écran 4.5-c.

- Une connexion est une requête du projet (`Request.protocol` `websocket`, `Request.websocket` :
  `WebsocketSpec`), lue et écrite en `info.type: websocket` par `opencollection/request.rs` : seuls
  l'adresse, les en-têtes, l'authentification et le message vont dans le fichier. L'attente, le
  délai, la fermeture, les assertions et les extractions vont dans
  `extensions.arnod.websockets.<chemin>` (`websocket/store.rs` : `merge` à la lecture, par
  `request_read`, la relecture d'un fichier et le run ; `save` après `request_save`), et suivent
  renommages, copies et suppressions comme le schéma d'un test (`flow/store.rs`).
- Le cœur joue la connexion (`Network::websocket`, R7) : poignée de main par le client du poste
  (proxy, autorités internes, cookies, jeton OAuth 2 ; `ws://` → `http://`), clé vérifiée, puis
  `websocket::converse` (trames écrites à la main dans `websocket/frame.rs`, sans crate ajoutée :
  ping, fragments, fermeture). La réponse est la 101, son corps le message attendu (sinon le
  dernier reçu), son fil dans `HttpResponse.websocket` (`WsTranscript`) ; l'attente devient
  l'assertion `attente` du résultat (`Workbench::outcome`), son échec expliqué par
  `websocket::wait_failure`. Les assertions et extractions lisent le message attendu.
- Dans un test (R8), une étape WebSocket (`Runner::listens`) est lancée sans être attendue :
  `flow::engine::run` la fait avancer pendant les étapes suivantes (`Listeners`), puis l'attend
  avant de finir ; ses valeurs extraites rejoignent alors les variables du test.
- Tests : `websocket/tests.rs` (faux serveur en mémoire), `workbench/v3_tests.rs` sur le serveur
  local `websocket/testserver.rs` (WebSocket et HTTP sur un même port : `POST /pay` libère
  `order.paid`).
- Interface : « Connexion WebSocket » des menus « + », marque `WS`, bouton « Connecter », onglet
  « Connexion » (`WebsocketEditor.vue` : message, attente écrite en une phrase, extractions,
  fermeture) ; la réponse montre « Messages » (`WebsocketMessages.vue`) à la place de « Corps », et
  « Connecté depuis … · N messages » au bout de ses onglets.

## Certificat client

Référence : `docs/plan-v3.md`, lot D (cas AU1, règles R9, R10, décision Q4), écran 3.4-d.

- Le projet ne dit que les serveurs : une entrée `clientCertificates` de l'environnement par
  serveur, `type: pkcs12`, `pkcs12FilePath: "coffre:"` et rien d'autre
  (`environment::set_client_cert_domains` ; un certificat PEM écrit par un autre outil est gardé).
- `network/client_cert.rs` : le PFX choisi est ouvert avec la phrase de passe saisie, réécrit sous
  un mot de passe tiré au hasard dans `projects/<id>/certificats/` du poste ; le coffre garde ce
  mot de passe, le fichier et le nom d'origine (`@certificatClient` de l'environnement), qui
  suivent un renommage, une suppression et son « Annuler ».
- Envoi (R10) : `Workbench::identity_for` ne lit le coffre que si l'hôte est listé (`*.` permis) et
  pose `Prepared.client_cert` ; `Network::client` construit un client par certificat (rustls
  `with_client_auth_cert`) qui ne suit pas une redirection vers un hôte non listé.
- Interface : `ClientCertCard.vue` (page des environnements), store `clientCerts`, commandes
  `environment_cert*` (sélecteur natif appelé depuis Rust, puis phrase de passe sur place).

## Connexion OAuth 2 et NTLM

Référence : `docs/plan-v3.md`, lot D (cas AU2, AU3), écrans 3.4-a et 3.4-d.

- OAuth 2 avec connexion (`OAuth2.flow` `authorizationCode`, écrit `flow: authorization_code`,
  `authorizationUrl`, `callbackUrl`, `pkce.disabled`) : réglé sur le projet seulement (« OAuth 2
  (connexion) » de `AuthEditor`). `Network::login` écoute en boucle locale (`127.0.0.1`, port de
  l'adresse de retour ou choisi), ouvre le navigateur du système (`startup::open_external`),
  attend le retour 5 minutes au plus, vérifie `state`, échange le code (PKCE S256 par défaut).
  Le jeton reste en mémoire ; il se renouvelle par son jeton de rafraîchissement, sinon l'envoi
  demande « Se connecter… » (carte du jeton des réglages du projet, `oauth2_token_renew`).
- NTLM (`AuthKind::Ntlm`, `type: ntlm` : identifiant, mot de passe, domaine) : `network/ntlm.rs`
  (NTLMv2 de MS-NLMP ; MD4, MD5 et HMAC-MD5 écrits à la main, sans crate) ; `Network::send`
  envoie la négociation, lit le défi d'une 401 et renvoie la requête avec la réponse, sur la même
  connexion du client. Le message d'authentification est masqué (`Prepared.hidden`) ; cURL copie
  `--ntlm -u "DOMAINE\utilisateur:$PASSWORD"`. « DOMAINE\utilisateur » remplace le domaine saisi.

## Import Postman

Référence : `docs/plan-v4-postman.md` (cas PM1 à PM7, règles R1 à R9), écran 2.3-d.

- `src-tauri/core/src/postman/` : `read` reconnaît un `.json` dont `info.schema` cite
  `schema.getpostman.com` v2.0 ou v2.1 et lit les `*.postman_environment.json` du même dossier
  (jamais écrits) ; `convert` (pur) produit le même `bruno::convert::Converted` que Bruno, chaque
  fichier validé contre le schéma (un élément invalide est signalé). Tests sur
  `postman/fixtures/`.
- `postman/tests_code.rs` reconnaît les lignes de test simples (`pm.response.to.have.status`,
  `pm.expect(…).to.eql/equal/below/above`, `pm.*.set("nom", <json>.chemin)`, alias
  `var j = pm.response.json()`) : assertions et extractions sans code ; un `pm.test` entièrement
  reconnu disparaît. Le reste reste dans `runtime.scripts` (ou `request.scripts`), exécuté à
  chaque envoi par `script/postman.js` (`pm`, `postman.*`, `tests[…]` ; `pm.sendRequest` refusé),
  chargé après `bruno.js`.
- `import.rs` : `SourceFormat::Postman` (un environnement Postman choisi seul est refusé, la
  collection est demandée) ; un script gardé est `toCheck` dans le rapport ;
  `ScriptChoice::Verified` (« Marquer comme vérifié ») le passe `verified` sans toucher au
  fichier. `ImportReportTab` lit le format : « À vérifier · N », « Avant · Postman ».

## SOAP

Référence : `docs/plan-v5.md`, lot A (cas SO1 à SO5, règles R1 à R6 ; décision Q3), écran 4.3-f.

- `core/src/xml/` (pur, crate `quick-xml`) : arbre XML (`parse`, `Document`, `Element`) et un
  sous-ensemble de XPath 1.0 (`xpath::evaluate` : `/`, `//`, noms comparés sans préfixe, `*`,
  `@attr`, `text()`, prédicats `[n]`, `[last()]`, `[nom]`, `[@a]`, `[x='v']`,
  `[local-name()='v']`, fonctions `count`, `local-name`, `string`, `boolean` ; refus expliqué du
  reste). Une cible d'assertion ou une source d'extraction qui commence par `/` (ou une de ces
  fonctions) est un XPath lu dans le corps (`xpath::is_xpath`).
- Contrat WSDL 1.1 (`contract/wsdl.rs`) : rangé dans `contracts/` en `.wsdl`, opérations des
  liaisons soap et soap12 (clé = nom de l'opération, POST au chemin de l'adresse), enveloppe
  d'exemple tirée des XSD ; `ContractSummary.wsdl`. Une requête créée depuis une opération est une
  requête SOAP (`wsdl::request_for`, adresse `{{baseUrl}}` + chemin).
- Requête SOAP : `Request.protocol` `soap`, `Request.soap` (`SoapSpec` : service, opération,
  version 1.1 ou 1.2, action, WS-Addressing, pièces jointes MTOM). Le fichier reste une requête
  `type: http` au corps XML ; `SoapSpec` va dans `extensions.arnod.soap.<chemin>`
  (`soap/store.rs`, `merge` à chaque lecture, `save` après `request_save`), et suit renommages,
  copies et suppressions comme le schéma d'un test (`flow/store.rs`). Créée avec l'assertion
  « SOAP Fault absent » (`//Fault` n'existe pas).
- Envoi (`soap/envelope.rs`, appelé par `resolve::prepare_with`) : `Content-Type` et `SOAPAction`
  selon la version, en-têtes WS-Addressing ajoutés à l'enveloppe, pièces jointes en
  `multipart/related` XOP (`Upload::Related`).
- Interface : marque `SOAP`, onglet « Enveloppe » (`SoapEditor.vue` : enveloppe, options ; les
  extractions XPath sont dans « Variables ») ; « Requête SOAP » des menus « + » ; « + Étape › SOAP » (`PaletteEntry` de
  `lib/flow.ts`, famille Appels), qui garde « Service » (contrats WSDL) et « Opération » sous
  l'adresse (`StepOperation`, `flows.fromOperation`).

## WS-Security

Référence : `docs/plan-v5.md`, lot B (cas WS1, règles R7, R8), écran 3.4-c.

- Authentification `wsse` (`AuthKind::Wsse`, `type: wsse` du schéma : identifiant et mot de
  passe) proposée à une requête SOAP seulement ; ses options vont dans `SoapSpec.security`
  (`WsSecurity` : jeton d'identité, mot de passe condensé, horodatage et sa durée, signature),
  donc dans `extensions.arnod.soap`. Hors SOAP, elle n'envoie rien.
- `soap/security.rs` (pur : heure, nonce et certificat fournis) ajoute `wsse:Security` à
  l'enveloppe au dernier moment (R7) : `Prepared.wsse`, appliqué par `Prepared::apply_security`
  dans `Workbench::exchange` après le choix du certificat client et avant `load_upload` (la racine
  d'un envoi MTOM comprise). Un `wsse:Security` déjà écrit est remplacé ; un mot de passe en clair
  rejoint `Prepared.hidden` (« Envoyé » montre l'enveloppe complète, masquée).
- Signature (R8) : c14n exclusif écrit à la main (`xml/c14n.rs`), références `#Body-1` et `#TS-1`
  (SHA-256), RSA-SHA256 ou ECDSA P-256 / P-384 par `ring`, `BinarySecurityToken` X.509 ; clé du
  certificat client de l'environnement pour l'hôte (V3 lot D), sinon l'envoi s'arrête et le dit.
  Vérifiée par `xmlsec1` (test `xmlsec_…` avec `ARNOD_WSSE_SORTIE`). Chiffrement : « à venir ».
- Interface : « WS-Security » du « Type » d'`AuthEditor` (`v-model:security`), dans « Auth » de la
  requête, étape d'un test comprise.

## Import SoapUI

Référence : `docs/plan-v5.md`, lot C (cas SU1, règle R9), écran 2.3-e.

- `src-tauri/core/src/soapui/` : `read` reconnaît un `.xml` de racine `soapui-project` (jamais
  écrit), `convert` (pur) produit le `Converted` de Bruno et Postman plus `Extras` (contrats
  WSDL tirés du cache de définition, `extensions.arnod.soap`, schémas des tests, Avant / Après),
  écrits par `import::write_extras` (contrat au nom libre, `service` suivi). TestSuite → dossier,
  TestCase → test, propriétés → `request.variables`, `${#…#nom}` → `{{nom}}`, assertions XPath,
  Contains, Not SOAP Fault, codes et SLA sans code, transfert → extraction XPath de la requête
  source ; le reste est signalé (`ItemStatus::Skipped` ou `ToCheck`). Tests sur
  `soapui/fixtures/`.
- Script Groovy (étape, Setup et TearDown d'un TestCase ou d'une TestSuite) : étape script vide
  portant `Step.rewrite` (`flow::Rewrite` : langage, code, étapes d'origine par nom). Tant qu'il en
  reste une, `flow::engine` refuse de jouer le test (R9). `flow/rewrite.rs` (pur) analyse le
  script : `def x = context.expand(…)`, `assert`, `setPropertyValue`, `gotoStepByName`,
  `testRunner.fail`, `log.*` ; tout couvert → proposition (`RewriteProposal`, aussi dans
  `FlowStepInfo.rewrite`), sinon rien n'est inventé. « Accepter la proposition »
  (`ScriptChoice::Proposal` : conditions et variables, l'identifiant suit) ou « Réécrire en
  JavaScript » (`Javascript` : étape script, code d'origine en commentaire) par `import_script`
  (rapport, « Annuler ») ou `flow_rewrite` (onglet du test, `StepPanel`).
- Interface : `ImportReportTab` pour `soapui` (« À réécrire · N », correspondances
  `SOAPUI_MAPPINGS`, proposition, « Ouvrir l'étape »), `ImportDialog` (résumé du projet).

## Catalogue des étapes signé

Référence : `docs/plan-v6.md`, lot A (cas CA1 à CA4, règles R1 à R4 ; décision Q1), écrans 4.4-a
à 4.4-d.

- `core/src/steps/index.rs` : index du catalogue (`src-tauri/steps/index.json` embarqué, format 1,
  version `AAAA.MM.JJ`, natures = définitions plus `since`, `reviewed`, `projects`, `requires`,
  `repository`). Un index téléchargé n'est cru que signé (Ed25519, `ring`) par la clé fournie à
  la construction (`ARNOD_STEPS_PUBKEY`, source `ARNOD_STEPS_URL`) et plus récent (R1) ; il est
  gardé dans `<données>/steps/` avec `catalogue.json` (dernière version vue, dernière
  vérification). Sans clé ni source, « Vérifier maintenant » le dit et l'index embarqué sert.
- Épinglage (R3, R4) : `extensions.arnod.steps` de `opencollection.yml` (`nature: version`) ;
  REST, SOAP et Script (`index::ALWAYS`) sont toujours dans le projet. Une nouvelle version est
  proposée (`StepNature.update`), jamais imposée. `steps::build` (pur) calcule ce que voit
  l'interface : `origin`, `runnable` (moteur livré), `trial` (essai de l'accueil), `inProject`,
  `pinned`, `new` (arrivée depuis la dernière visite, `FIRST_SEEN` sur un poste neuf).
- Moteurs connus de la validation : intégrés `http`, `soap`, `script`, `ui`, `batch`, `ssh`, et
  WASM (module `.wasm`, empreinte SHA-256, `WASM_ABI`) ; tous les moteurs intégrés sont livrés
  (`READY_ENGINES`, `ssh` depuis le lot G). Champ `secret` : masqué, gardé au coffre.
- Commandes `steps_catalog(project)`, `steps_check`, `steps_seen`, `steps_pin` (émet
  `arnod://projet` en portée `steps`). Interface : store `steps` (`loadFor`, `viewOf`, `pin`,
  `news`), `StepsCatalog.vue` (vue pleine `navigation.showSteps(projet)`, barre commune, liste, fiche à
  la demande, « Annuler »), `StepPicker` avec `project` (bandeau des nouveautés, natures du
  catalogue), commande « Catalogue des étapes » de Ctrl+K (`lib/paletteCommands.ts`). Faux cœur : `tests/fakeSteps.ts` lit l'index embarqué.

## Moteur WASM et nature SQL

Référence : `docs/plan-v6.md`, lot B (cas NA1, règles R2, R5, R6), écran 2.1-a ter.

- Un module est une crate `no_std` de `src-tauri/steps/wasm/<nom>/` (cible
  `wasm32-unknown-unknown`, ABI d'`abi/` : `arnod_alloc`, `arnod_run(ptr, len) -> u64`, entrée et
  sortie en JSON), copiée en `<nom>.wasm` et embarquée (`steps/run.rs`, `MODULES`).
  `node scripts/steps-wasm.mjs` la reconstruit et reporte son empreinte dans `steps/index.json` ;
  un test Rust vérifie l'empreinte (R2) : un module qui diffère n'est jamais chargé.
- `core/src/wasm.rs` interprète par `wasmi` 1 (la version 2 plantait sous Windows, accès
  refusé, même en répartition portable ; `opt-level = 3` pour wasmi en développement) sur
  un fil à grande pile, carburant `FUEL`, mémoire `MEMORY_LIMIT`. Fonctions hôtes du module
  `arnod` seulement : réseau TCP vers les adresses permises, `now_ms`, `random`, `last_error`.
- Adresses permises (R5) : `Definition.network` (`{ field, port }`) tire `hôte:port` de la valeur
  du champ (`run::allowed`) ; rien d'autre ne s'ouvre. Délai saisi lu par `run::parse_timeout`.
- Nature SQL (`steps/wasm/sql/`) : protocole PostgreSQL 3 écrit à la main (mot de passe en clair,
  MD5, SCRAM-SHA-256 avec signature du serveur vérifiée), requête étendue, `:nom` → `$n` hors des
  chaînes, cellules typées par OID, limite de lignes, erreur SQLSTATE. Tests contre un faux
  serveur (`steps/run_tests.rs`) ; une vraie base si `ARNOD_PG_TEST` (`hôte:port/base`),
  `ARNOD_PG_USER`, `ARNOD_PG_PASSWORD`.
- Essai depuis l'accueil : une nature dont le module est embarqué est `trial` et reconnue
  (`steps::trial_natures`) ; `steps_run` la joue hors du fil du runtime et rend `StepRunResult`
  (résumé, message et code, tableau). Rien n'est gardé ; une variable `{{…}}` est refusée.
  Interface : `TryStep` (« Essayer », « Exécution en cours… »), `StepRunOutput.vue` ; faux
  cœur : `runStep` de `tests/fakeSteps.ts`.

## Nature Kafka

Référence : `docs/plan-v6.md`, lot E1 (cas NA3, règle R5), écran 2.1-a quater.

- Module `steps/wasm/kafka/` (`no_std`) : protocole Kafka écrit à la main (`wire.rs`) :
  ApiVersions v0 d'abord, puis Metadata (v1 à v8 selon le serveur), Produce v3, ListOffsets v1 et
  Fetch v4, versions gardées par Kafka 4 (KIP-896) ; lots de messages version 2 (CRC-32C,
  entiers variables), sans compression ni transactions ; ni SASL ni TLS (un serveur qui ferme la
  connexion le fait dire).
- « Publier » : partition de la clé par murmur2, comme le client Java (sans clé : au hasard),
  `acks=all`, horodaté à l'heure du poste (`now` de l'entrée, posé par `run::execute_in`).
  « Attendre » : positions de départ par ListOffsets (fin ou début du topic), puis Fetch par
  leader jusqu'au délai (moins une marge, pour dire ce qui a été lu) ; « Message attendu si »
  (`check.rs` : `value.chemin = valeur`, `!=`, `contient`, `key = …`, « et » ; sans opérateur,
  texte contenu) et la clé exacte.
- R5 : `run::allowed` prend chaque serveur de « Serveurs » (virgules), ou les hôtes d'un sujet
  `kafka://hôtes/topic` ; un leader annoncé ailleurs n'est pas joint (« ajoutez-le à
  « Serveurs » »). Tests contre un faux serveur (`steps/kafka_tests.rs`, CRC-32C et murmur2
  vérifiés sur les valeurs de référence) ; un vrai serveur si `ARNOD_KAFKA_TEST` (`hôte:port`,
  topic `arnod-test`) ; faux serveur des e2e : `e2e/fakeKafka.ts`.

## Nature gRPC

Référence : `docs/plan-v6.md`, lot F1 (cas NA4, règle R5), page 4.4 (sans écran propre).

- Module `steps/wasm/grpc/` (`no_std`) : HTTP/2 en clair (h2c, connaissance préalable) écrit à
  la main (`lib.rs` : préface, réglages, contrôle de flux, `RST_STREAM`, `GOAWAY`, réponse HTTP/1
  expliquée), HPACK (`hpack.rs` : envoi en littéraux non indexés, lecture complète avec Huffman
  et table dynamique), `.proto` (`proto.rs` : paquets, imports, messages et énumérations
  imbriqués, `map`, `oneof`, types bien connus fournis), protobuf ↔ JSON (`pb.rs` : noms JSON en
  camelCase, int64 en texte, bytes en base64, énumérations par nom, champs compressés).
  Seul l'appel unaire : une méthode en flux est refusée, ni TLS (`grpcs://`) ni compression.
  Message 60 Ko au plus, réponse 4 Mo ; `grpc-timeout` d'après « Délai ».
- Fichiers lus par le cœur (`steps/files.rs`) : `Definition.files` nomme les champs qui donnent
  un chemin relatif à la racine du projet (au dossier personnel pour un essai) ; le cœur lit le
  fichier et ses `import` (32 fichiers, 1 Mo chacun), jamais hors de la base, et les passe au
  module par chemin (`files` de l'entrée). Statut gRPC en échec : `message` « NOT_FOUND (5) :
  … » et `code` ; réponse en JSON dans `StepRunResult.output` (« Réponse » de
  `StepRunOutput`).
- R5 : un champ de `network` qui est le sujet (`subject.key`) lit le sujet (`grpc://hôte:port`,
  port 50051 par défaut). Tests contre un serveur `h2` (`steps/grpc_tests.rs`) ; faux serveur des
  e2e : `e2e/fakeGrpc.ts` (`node:http2`).

## Nature Batch et étapes du catalogue

Référence : `docs/plan-v6.md`, lot B2 (cas NA2, règles R3, R6), écrans 2.1-a quinquies et 4.4-b.

- Nature Batch (moteur intégré `batch`, `steps/batch.rs`) : commande lancée par le shell du poste
  (`/bin/sh -c`, `cmd.exe /d /s /c` par chemin absolu), dossier de travail relatif à la racine du
  projet (au dossier personnel pour un essai), réussie si le code de sortie est celui attendu ;
  le délai arrête tout le groupe de processus (`kill(-pid)`, `taskkill /T`) ; sortie coupée à
  64 Ko (`StepRunResult.output`). « Un serveur SSH » passe par `ssh::run_command` (lot G).
- Étape d'une nature du catalogue (`Action::Nature` : `nature`, `subject`, `values` ;
  `StepKind::Nature`) : insérée par `flow_add_step` (`nature`, `flow::edit::add_nature`) si la
  nature est dans le projet (R3, `steps::project_nature`) ; jouée par `Runner::nature`
  (`workbench/run.rs`, hors du fil du runtime) après le remplacement des `{{…}}`. Un dossier sans
  sous-dossier dont le schéma porte une telle étape est un test (`tree::number_steps`).
- Champ secret (R6) : `flow_save` et `hooks_save` le rangent au coffre
  (`flow::edit::stash_secrets`, clé `step_secret_key` : projet, test, étape, champ) et n'écrivent
  que `coffre:` ; une référence `{{…}}` reste écrite ; vidé, il quitte le coffre. Un secret absent
  du coffre arrête l'étape avant tout envoi.
- Interface : palette (`nature:<id>`, `entryNature` de `lib/flow.ts`), `StepPanel` (champ
  principal et `NatureForm` `in-step`, secret gardé jamais montré), libellé `stepKindLabel`.

## SSH : Batch sur un serveur et SFTP

Référence : `docs/plan-v6.md`, lot G1 (cas NA2, NA5, règles R5, R6 ; Q2 révisée), écran
2.1-a quinquies et page 4.4.

- `core/src/steps/ssh.rs` : client `russh` (Rust, cryptographie par `ring`, sans libssh2 ni
  OpenSSL : Windows et ligne de commande musl compris) et `russh-sftp`. Le travail tourne sur un
  fil à lui avec son runtime (`execute_in` est appelé hors du fil du runtime). Seul le serveur
  écrit dans l'étape est joint (R5) : `parse_server` lit `hôte`, `hôte:port`, `utilisateur@`,
  `[v6]:port`, `ssh://`, `sftp://…/chemin`.
- Clé du serveur : vérifiée contre `~/.ssh/known_hosts`, puis contre celui d'Arnod
  (`ssh::set_known_hosts`, posé par `lib.rs` : `<données>/ssh/known_hosts`) ; une clé qui a
  changé est refusée, un serveur inconnu accepté et retenu (comme `accept-new`), ce que dit
  `StepRunResult.message` d'une réussite (affiché estompé, `run__message--note`). La ligne de
  commande, en lecture seule, ne retient rien.
- Champ secret (R6, au coffre dans un projet) : un texte qui commence par `-----BEGIN` ou
  `PuTTY-User-Key-File-` est une clé privée sans phrase de passe, sinon un mot de passe.
  L'utilisateur vient de « Utilisateur », sinon de `utilisateur@` dans l'adresse.
- Batch distant (`run_command`) : `cd '<dossier>' && commande` (`remote_command`, `quote`),
  délai de la nature (le canal est fermé), code de sortie attendu, sortie coupée à 64 Ko.
  SFTP (`sftp`, moteur intégré `ssh`) : « Lire » (4 Mo au plus, contenu texte dans
  `StepRunResult.output`, sinon « (contenu binaire, …) ») ou « Déposer » un fichier du projet
  (relatif à la racine, jamais hors d'elle, 50 Mo au plus) ; « « chemin » n'existe pas sur le
  serveur » et « Accès refusé » dits en clair.
- Tests : `steps/ssh_tests.rs` contre `steps/ssh_testserver.rs` (serveur `russh` sur
  127.0.0.1 : interprète factice, SFTP en mémoire, le même sous Windows) ; l'exemple
  `core/examples/serveur_ssh.rs` le lance seul pour les e2e (`e2e/fakeSsh.ts`, construit par
  `npm run build:e2e`). Interface : « sftp:// » reconnu, `TryStep` joue toute nature
  `origin: catalog` par `steps_run`, sortie titrée « Contenu » pour SFTP.

## Étape IHM

Référence : `docs/plan-v6.md`, lots C1 et D1 (cas IH1 à IH3, règles R7 à R9), écrans 4.3-h et
4.3-i.

- Une étape IHM (`Action::Ui` : `headless`, `actions` ; `StepKind::Ui`) est insérée par
  `flow_add_step` quand la nature `ui` (moteur intégré `ui`) est dans le projet. Actions
  (`ui::Action`) : ouvrir, saisir, cliquer, vérifier, lire, attendre ; cible par texte visible,
  champ (libellé, `aria-label`, `placeholder`) ou CSS. Ce que lit une action « lire » passe aux
  étapes suivantes.
- `core/src/ui/` : le navigateur du poste (`browser.rs` : Edge, Chrome ou Chromium, ou
  `ARNOD_NAVIGATEUR` ; profil temporaire, `--no-sandbox` sous root seulement), piloté par le
  protocole DevTools sur un WebSocket écrit à la main (`cdp.rs`, trames de `websocket::frame` ;
  `/json` en HTTP/1.1, lu jusqu'à `Content-Length`). `play.rs` joue les actions (recherche dans la
  page en JavaScript, clic par `Input.dispatchMouseEvent`, attente au délai de l'action) ; une
  action en échec arrête l'étape, sa capture comprise. Console et réseau sont relevés.
  Au lancement, la première page a 30 s pour répondre (`READY`) : au premier démarrage d'Edge sur
  une machine chargée, DevTools s'ouvre bien avant elle.
- Captures : `ui::play_kept` les range dans `projects/<id>/ihm/` du poste (20 dernières
  exécutions, `MAX_KEPT`), jamais dans le projet ; `RunItem.ui` (`ui::Run`) les cite par chemin
  relatif, et `ui_capture` les rend en `data:` (la CSP n'accepte que ces images).
- Interface : `UiStepEditor.vue` (définition, 4.3-h), `UiExecution.vue` (Résultat, Actions,
  Console, Réseau, 4.3-i), capture lue par `steps.capture`. Tests du moteur sur une page locale
  (`ui/tests.rs`, sautés sans navigateur).
- Enregistreur (D1, R9) : `ui/record.rs`. `Recorder::start` ouvre le navigateur avec sa fenêtre,
  pose un script dans chaque page (`Page.addScriptToEvaluateOnNewDocument`) qui relève clics et
  saisies (`change`) et les remet par une liaison (`Runtime.addBinding`) ; un fil à lui lit les
  événements. `Recording::add` (pur) en fait des actions : clic par texte court, sinon libellé,
  sinon CSS ; saisie par libellé, la suivante du même champ la remplace ; un champ mot de passe
  n'est jamais lu, il devient `{{variable}}` tirée du libellé (`variable_name`), listée dans
  `secrets`. Une navigation hors geste devient « Ouvrir ». Commandes `ui_record_start` (un seul
  à la fois, rend la version du navigateur) et `ui_record_stop` ; chaque geste et la fermeture
  du navigateur passent par `arnod://ihm-enregistrement`. Interface : store `steps`
  (`startRecording`, `stopRecording`), `recordingStart` et `mergeRecorded` de `lib/flow.ts`.

## Mocks

Référence : `docs/plan-v5.md`, lot D (cas MK1 à MK3, règle R10), écrans 3.5-a à 3.5-d.

- Un mock est déclaré dans `extensions.arnod.mocks.<nom>` de `opencollection.yml` (`MockSpec` :
  contrat, port, environnement et variable qui pointent sur lui, réglages par endpoint : délai,
  règles) ; `mock/store.rs` le lit et l'écrit. Ses endpoints viennent du contrat (OpenAPI : chaque
  opération, sa réponse d'exemple ; WSDL : chaque opération, son enveloppe de réponse), jamais
  d'une copie.
- Le cœur simule (`mock/respond.rs`, pur) : rapprochement de l'appel (chemin du contrat sans son
  préfixe, `{id}` vaut un segment ; SOAP par `SOAPAction` ou le premier élément du corps), règles
  dans l'ordre (`flow::check::evaluate` sur l'en-tête et le corps reçus, XPath compris), sinon
  l'exemple du contrat, dont les champs scalaires reprennent ceux de la requête ; un appel non
  simulé reçoit une 404 qui liste ce que le mock simule.
- Serveur (`mock/server.rs`) : HTTP/1.1 écrit à la main sur le runtime du cœur, `127.0.0.1`
  seulement, `keep-alive`, délai, arrêt par un `watch`. `Mocks` (registre partagé, `app.manage`
  et `Workbench::set_mocks`) démarre, arrête (`stop_all` à la sortie d'Arnod), garde le journal
  (`MAX_CALLS`, `Authorization` masqué) et prévient un `MockListener` : `arnod://mocks` (mocks en
  cours) et `arnod://mock-appel` (chaque appel). Un envoi d'Arnod vers un mock y est annoncé
  (`Mocks::announce`) : l'appel porte la requête ou l'étape d'origine. Un run sur l'environnement
  d'un mock le démarre (`Mocks::ensure_for`).
- « Nouveau mock » (`mock_proposal`, `mock_create`) : nom sans « API », port libre à partir de
  4010, variable de l'environnement lue dans les requêtes liées au contrat, sinon `baseUrl` ;
  la variable partagée de l'environnement est réécrite vers le mock. « Ajouter cet endpoint au
  contrat… » (`mock_add_endpoint`, OpenAPI seulement) ajoute l'opération au contrat avec le chemin
  généralisé (`trial::generalize`).
- Interface : `MocksSection` (barre latérale, section dépliable, « Plus » la propose), contenu
  `mock` (`MockTab` : endpoints, règles enregistrées seules, port ; vue « Journal » avec le
  dernier run du projet et `MockJournal`), `NewMockDialog` (aussi par le « ⋯ » d'un contrat),
  `MocksStatus` dans la barre d'état ; store `mocks`, affichage dans `lib/mocks.ts` (pur). Faux
  cœur : `tests/fakeMocks.ts`.

## Recette en liste et détail

Référence : `docs/plan-recette-courte.md` (cas RE1 à RE12, règles R1 à R10), écrans 6.2-a à 6.2-a
quater, 6.3-b à 6.3-c ter, 6.3-f, 6.4-b, 6.4-b bis, 4.6-c, 4.9-c et 6.7-d.

- Les pages Exigences, Anomalies et d'une campagne ont la forme des pages requête, test et contrat :
  barre, liste (`page__list`), détail (`page__detail`, sa barre en `h3`). Le détail d'une exigence ou
  d'une anomalie est le composant de son onglet, avec `in-list` : la barre latérale, un lien et
  « Ouvrir dans un onglet » l'ouvrent dans cet onglet, sa liste la montre sur place.
- L'élément montré vit dans le cœur (`Tab.step`, `ShownStep::Other` ; `Content::has_list` dit quels
  contenus en ont un) : il survit au détachement et à la fermeture d'Arnod (RE12). `useShownId`
  l'accorde à l'onglet ; `useShownRow` y ajoute la règle d'une liste filtrée : sans choix la première
  ligne, qui le reste tant que la liste l'affiche, et une liste vide laisse à droite ce qui y était. Ni
  un filtre, ni une exécution, ni un changement venu d'ailleurs ne choisit (R6).
- `useRowKeys` : un seul arrêt de tabulation, ↑ ↓, Début et Fin ; chaque ligne porte `data-item`.
  `useShownSheet` garde la fiche précédente jusqu'à ce que la suivante soit lue ; le store ne relit que
  les fiches affichées (`lib/holds.ts`).
- Filtre (R8) : `ListFilter`, premier élément de la liste. Critères, menu et phrase d'une liste vide
  sont purs (`lib/requirementList.ts`, `lib/anomalyList.ts`), gardés par page dans le store. Une
  exigence créée ou reliée que le filtre cacherait ne lève que le critère qui la cache
  (`filterShowing`).
- Rien de ce qui est saisi ne se perd en changeant de ligne ou d'onglet (R7) : une exigence en cours
  d'écriture (la ligne dit « brouillon ») et le commentaire d'une anomalie vivent dans leur store, par
  élément ; la conclusion d'un compte rendu s'enregistre aussi quand son champ disparaît
  (`onBeforeUnmount` : un champ retiré de la page ne dit pas qu'on le quitte).
- Un élément lu change de fiche sans perdre le focus : un bouton du détail qui disparaît le rend à la
  ligne montrée (`focusShown`).

## Recette : produits et versions

Référence : `docs/plan-v7.md`, lot A (cas PV1 à PV3, règles R1, R2 ; décisions Q1, Q3), écrans
6.1-a à 6.1-c.

- La recette vit dans `recette/` du projet (dossier réservé, `tree::RESERVED_DIRS`), en YAML propres
  à Arnod (le schéma OpenCollection ne la décrit pas), lus et écrits par `core/src/recette/` ; un
  fichier illisible ou d'un format plus récent est signalé et jamais réécrit (R1, `store::update`).
  Le surveillant classe `recette/` à part (`FilesChange.recette`, portée `recette` de
  `arnod://projet`) ; la synchronisation ne le prend pas pour des requêtes.
- Produits (`recette/produits.yml`, `products.rs`, pur) : noms uniques sans casse, identifiants
  stables tirés du nom (une version : `<produit>-<numéro>`, unique dans le projet) ; l'ordre des
  versions est celui de la liste (R2) : « antérieure ou égale » se lit sur la liste, jamais sur le
  texte du numéro. « Marquer livrée » pose la date du jour (`recette::today`). Une suppression rend
  un jeton pour « Annuler » (`recette_undo`). `Products::ensure_version` retrouve ou crée un produit
  et sa version par leur nom.
- Version métier d'un test (Q3, `versions.rs`) : étiquette interne `version:<id>` du `folder.yml` du
  test (`is_internal_tag` : jamais montrée, comme `exig:`) ; sans elle, la première version du
  produit. Les versions d'un test sont des copies sœurs `Nom` et `Nom (v3)`
  (`recette_test_new_version`, schéma copié) ; `versions::applied` retient pour une version la plus
  récente antérieure ou égale et dit pourquoi.
- Interface : section `ProductsSection` (dépliable, proposée par « Plus » jusqu'au premier
  produit), contenu `product` (`ProductTab` : produit en 6.1-a, version en 6.1-b),
  `NewVersionDialog` (6.1-c), store `recette` ; « Version métier » et « Nouvelle version du test »
  du menu ⋯ d'un test (`TreeRow`). Affichage dans `lib/recette.ts` (pur). Faux cœur :
  `tests/fakeRecette.ts`.

## Exigences

Référence : `docs/plan-v7.md`, lots B1 et B2 (cas EX1 à EX4, règles R3 à R5), écrans 6.2-a à 6.2-d.

- Une exigence est un fichier `recette/exigences/<dossiers…>/<ID>.yml` (le nom du fichier est
  l'identifiant, vérifié à la lecture) ; un dossier est un répertoire dont le nom est le libellé.
  `recette/requirements.rs` (pur) tient les règles : identifiant proposé d'après le dossier
  (`prefix_for`, `next_id`), critères `C1…` jamais renumérotés (`lastCriterion`), en vigueur
  (R3 : `since` ≤ V ≤ `until`, ordre de la liste des versions), modifications (`changes`) et
  « le sens change » (`replace` : l'ancienne prend fin, la remplaçante commence à la version
  suivante avec les mêmes critères, R4). `req_files.rs` lit et écrit (fichier illisible listé dans
  `problems`, jamais réécrit) ; un identifiant supprimé rejoint `recette/identifiants.yml` et n'est
  jamais repris (R5).
- Lien d'un test (Q2) : étiquette `exig:<ID>[#Cn]` du `folder.yml` du test, jamais montrée ;
  `req_view.rs` calcule l'état (`ended`, `covered`, `partial`, `uncovered`), la couverture des
  critères et les tests qui couvrent. Supprimer une exigence retire ses étiquettes. Les liens ne
  vivent que sur un test : l'éditeur d'une étape montre ceux de son test.
- Commandes `recette_requirement*` (`commands/requirements.rs`) ; une modification rend la vue et
  un jeton pour « Annuler » (`recette_requirement_undo`, `tree::undo::Undo`, dossiers retirés
  compris). Contenus `requirements` (référentiel ou dossier) et `requirement` (`id` nul : nouvelle).
- Interface : `RequirementsSection` (dépliable, proposée par « Plus »), `RequirementsTab` (6.2-a et
  a bis ; `RequirementList` groupe par dossier, un titre de groupe ouvre sa page et reçoit une exigence
  glissée, `useRequirementDrop`), `RequirementTab` (fiche : `RequirementCriteria`,
  `RequirementTests`, `RequirementLife`), `RequirementEntry` (« + Exigence » et « Modifier » dans le
  détail ; formulaire `RequirementForm`, vérification 250 ms après la frappe), `RequirementDialogs`
  (déplacer, terminer, supprimer : « Terminer » recommandé pour une exigence couverte) ; store
  `requirements`, affichage dans `lib/requirements.ts`, `requirementList.ts` et `requirementEntry.ts`
  (purs). La page d'un dossier renommé ou déplacé, et celles de ses sous-dossiers, gardent filtre et
  exigence choisie. Faux cœur : `tests/fakeRequirements.ts`.
- `RequirementRow.failed` : un de ses tests est en échec à sa dernière exécution ; la page le relit
  quand un statut change (`useTestResults`).
- Liens et couverture (B2, `req_links.rs`, pur sauf l'écriture) : `test_coverage` (« Couvre » :
  liens du test et exigences en vigueur dans sa version métier), `set_links`, `propose_test` et
  `create_test` (« + Créer un test » : nom tiré du critère, dossier où sont la plupart des tests de
  l'exigence, étiquettes `version:` et `exig:`, première étape sur un endpoint), `coverage` d'une
  version (couvertes, en échec, sans test, par type, priorités) et `coverage_csv`. Le dernier
  résultat d'un test vient des statuts du poste (`test_result`). Import CSV (`req_import.rs`) :
  colonnes reconnues sans casse ni accents, aperçu (`plan`) puis écriture (`apply`, « Annuler »).
  Interface : `CoversField` (sous la barre d'un test ; seulement si la section « Exigences » est
  affichée ou si le test porte un lien), `RequirementLinkDialogs`,
  `RequirementsCoverage` (onglet « Couverture » du référentiel).

## Campagnes

Référence : `docs/plan-v7.md`, lot C1 (cas CP1 à CP3), et `docs/plan-recette-courte.md` (RE1 à RE7),
écrans 6.3-0 à 6.3-f et 4.9-c.

- Une validation est celle d'une version métier : `recette/validations/<version>/validation.yml`,
  une campagne par fichier à côté, ses exécutions numérotées par environnement (`E<n>`, écrites à
  la fin du run) ; un plan de test est `recette/plans/<id>.yml` (dossiers entiers suivis, tests
  choisis). `core/src/recette/campaigns.rs` (pur : tests joués, évolution, verdict, compte rendu,
  Markdown) et `camp_files.rs` (lecture, écriture, `launch_tests`, `record_execution`). Verdict :
  « Validée » (tout réussi), « Validée avec réserves », « Non validée » (aucun test réussi).
- Une campagne se lance sur l'environnement actif du projet (`recette_campaign_launch`) : l'établi
  joue ses tests (`Workbench::start_run_then`, un dossier de test dans `only` le prend entier),
  puis le rappel écrit l'exécution et diffuse la portée `recette`. Une campagne par étiquettes
  fige la liste jouée à chaque exécution ; une campagne clôturée ne se lance pas.
- Une fenêtre crée tout (`NewCampaignDialog`, RE1 à RE3) : `recette/new_campaign.rs` propose
  (`recette_campaign_proposal` : produit, version, tests, nom, ce qui empêche de créer, par champ),
  puis `recette_campaign_create` écrit d'un coup le produit, la version, la validation et la campagne,
  ou rien (R1) ; un seul « Annuler » les retire. N'écrivez pas ces fichiers l'un après l'autre depuis
  l'interface. Un nom connu est repris sans casse (R2).
- « Tout le référentiel » (`Campaign.folders` : `""`) est relu à chaque exécution et ne prend, d'un
  test à plusieurs versions métier, que celle qui s'applique (`versions::applicable`, R3). Une campagne
  qui a des dossiers s'écrit en format 2, qu'un Arnod plus ancien refuse de réécrire.
- Pourquoi un test échoue (R4) : `recette/failures.rs` (`FailureRow` : étape, cause, catégorie,
  endpoint, anomalie ; `HistoryPoint` : ses passages), lu par la campagne (`EvolutionRow`) et par le
  tableau de bord ; pendant l'exécution, `RunTest.failure`. L'interface n'en a qu'un détail
  (`TestDetail`, `TestDetailActions`). « Modifier » règle les tests joués par environnement ; un test
  disparu se retire seul (`CampaignEdit.drop`).
- Commandes `recette_validation*`, `recette_campaign*` (dont `report`, `report_export` : sélecteur
  natif appelé depuis Rust, Markdown), `recette_plan*` (`commands/campaigns.rs`, « Annuler » par
  `recette_campaign_undo`). Contenus `validation`, `campaign`, `testPlan` ; section
  `CampaignsSection` (proposée par « Plus », `SECTIONS` de `commands/templates.rs` concorde avec
  `MORE_SECTIONS`, vérifié par un test). Store `campaigns`, affichage dans `lib/campaigns.ts` et
  `lib/campaignPage.ts` (purs : tests d'une page, exécution en cours, passages).
  Faux cœur : `tests/fakeCampaigns.ts`, `tests/fakeNewCampaign.ts`.
- `arnod run --campagne NOM` (ou `version/NOM`) joue les tests d'une campagne sur l'environnement
  choisi, en lecture seule : l'exécution n'est pas enregistrée.

## Étapes manuelles

Référence : `docs/plan-v7.md`, lot D1 (cas MA1), écrans 4.6-a à 4.6-c et 5.3-b.

- Étape `Action::Manual` (`action`, `expected` ; `StepKind::Manual`, « Manuelle », famille
  interface) : vide, elle est « à configurer » (`reconcile::incomplete`) ; un dossier dont le
  schéma n'a que des étapes manuelles est un test. Le moteur (`flow/engine.rs`) remplace les
  `{{…}}`, signale l'attente (`Report.manual`, `RunItem.manual` : `ManualStep`, `waiting`) puis
  attend `Runner::manual` ; Réussi continue, Échec échoue, Bloqué est une erreur (« Bloqué :
  commentaire »). Le test attend, les autres tests du run continuent.
- Attente (`workbench/run.rs`) : un `oneshot` par ligne dans `RunHandle.manual`, libéré par
  `Workbench::answer_manual` (commande `run_manual_answer`) ou par l'arrêt du run. Un
  `ManualAsker` posé (`Workbench::set_manual_asker`) répond à la place : `arnod run` demande au
  terminal (`TerminalAsker`, `output::manual_prompt`, `parse_manual` : r, é ou b et un
  commentaire, trois essais ; sans terminal, « Bloqué · Pas de réponse au terminal. »).
- Interface : `StepPanel` (définition, 4.6-a), `components/manual/` : `ManualAnswerCard` (dans
  l'onglet du test, 4.6-b, et dans la page de la campagne, à droite du test qui attend, 4.6-c),
  `ManualDialog` (`SharedDialogs`), `ManualStatus` (barre d'état). Store `manual`, affichage dans
  `lib/manual.ts` (pur).

## Anomalies

Référence : `docs/plan-v7.md`, lot E1 (cas AN1, AN2, règle R7), écrans 6.4-a à 6.4-e.

- Une anomalie est un fichier `recette/anomalies/<produit>/<version>/<environnement>/ANO-NNNN.yml`
  (environnement en slug), ses pièces jointes dans `ANO-NNNN/` à côté (requête envoyée, réponse
  complète, chronologie, `test.yml`). `recette/anomalies.rs` (pur) tient le cycle : Créée → Prise
  en compte → En correction → Corrigée · à vérifier → Clôturée, ou Rejetée ; chaque événement est
  daté et signé (`recette::author` : `ARNOD_AUTEUR`, sinon l'utilisateur du système). Numéro : le
  plus grand `ANO-` du projet plus un, fichiers illisibles compris, jamais repris.
- R7 : « Clôturée » ne passe jamais par `set_status` ; `close` exige un rejeu réussi
  (`record_replay`). Rouvrir en correction efface le rejeu et la résolution. Le rejeu
  (`recette_anomaly_replay`) joue le test d'origine (sinon la requête) par l'établi sur
  l'environnement de l'anomalie (`start_run_then`), puis écrit son issue et diffuse la portée
  `recette`.
- Proposition (`ano_files::propose`, AN1) : depuis le dernier résultat de la requête
  (`ResultBook`) : assertions en échec (attendu et obtenu), environnement de l'envoi, version
  métier du test (sinon la version en cours), exigence (`exig:`), contrat, endpoint ; `existing`
  quand une anomalie ouverte signale déjà ce test sur cet environnement (« Ajouter à ANO-… »,
  `recette_anomaly_occurrence`). Sans version dans le projet, `newPlace` propose un produit et une
  version à créer avec elle (6.4-a ter, `ano_files::create_in_new_place`, tout ou rien).
- Interface : « Créer une anomalie » sur une assertion en échec (`AssertionFailure`),
  `AnomalyDialogs` (`SharedDialogs` : création, pièce jointe, rejeu sur un environnement protégé),
  section `AnomaliesSection` (produit → version → environnement, proposée par « Plus » jusqu'à la
  première anomalie), contenus `anomalies` (`AnomaliesTab`, 6.4-b : liste d'une version ou de toutes,
  filtrée sur les ouvertes au départ) et `anomaly` (`AnomalyTab`, 6.4-c à e) ; la même fiche dans les
  deux (`AnomalySheet`, `AnomalyFollowUp`). Changer de version dans « Filtrer ▾ » ouvre la page de
  cette version avec les mêmes critères (`filterIn`). Store `anomalies`, affichage dans
  `lib/anomalies.ts` et `lib/anomalyList.ts` (purs). Faux cœur : `tests/fakeAnomalies.ts`.

## Outil du fabricant

Référence : `docs/plan-v7.md`, lot E2 (cas AN3, règles R7, R8), écrans 6.4-f, 6.4-a et 6.4-c.

- `recette/outil.yml` (`recette/tracker.rs`, `TrackerConfig`) : GitHub, GitLab ou Jira, hôte, dépôt
  ou clé du projet, compte (Jira), correspondance des statuts (`default_mapping`, complétée par
  `normalized`). Le jeton va au coffre (`token_key` : `arnod-outil:<outil>:<hôte>`), jamais dans
  le projet (R8) ; sans coffre, `commands::tracker::TrackerTokens` le garde pour la session
  (`TokenPlace::Session`, dit par la fenêtre).
- API par `Network::raw` : GitHub (`api.github.com` ou `<hôte>/api/v3`) et GitLab (`/api/v4`,
  projet encodé) portent le statut par un libellé et l'état ouvert / fermé ; Jira (`/rest/api/2`,
  Basic `compte:jeton`) par ses transitions (`to.name`). `Anomaly.ticket` (`Ticket` : clé, adresse,
  statut vu, `seen` événements échangés, identifiants des commentaires connus, `syncedAt`).
- Synchroniser (`tracker::sync`) : reprendre d'abord ce que dit l'outil (`apply_remote` :
  commentaires signés « Nom (fabricant) », statut ramené par la correspondance ; « fermé » revient
  « Corrigée · à vérifier », R7), puis envoyer les événements d'Arnod depuis `seen` (`outgoing`,
  jamais ceux du fabricant) et le statut. Ce qui a été repris est écrit même si l'envoi échoue ;
  `seen` n'avance que sur ce qui est parti.
- Commandes `recette_tracker*`, `recette_anomaly_ticket`, `recette_anomaly_sync`,
  `recette_anomaly_ticket_open` (adresse `http(s)` du ticket seulement). Interface :
  `TrackerDialog` (dans `AnomalyDialogs`, ouvert depuis `AnomaliesTab`), « Créer aussi dans … »
  de la création, ticket et « Synchroniser » dans `AnomalyTab` ; le store `anomalies` synchronise
  après chaque statut, commentaire, clôture ou rejeu fait dans la fenêtre. Faux cœur :
  `tests/fakeAnomalies.ts` ; e2e : `e2e/fakeJira.ts`.

## Critères de sortie et PV

Référence : `docs/plan-v8.md`, lot A (cas CS1 à CS5, règles R1 à R4 ; décisions Q2 à Q4), écrans
6.5-a à 6.5-e.

- Modèle du projet : `recette/criteres.yml` (`recette/criteria.rs`, pur : natures fermées
  `CriterionKind`, défaut 95 % / 0 / 0 / 0 / tous) ; une validation peut ajuster ses seuils
  (`Validation.criteria`) et choisir son environnement de décision (`decision_environment`, sinon
  celui du modèle, puis de la dernière exécution, puis le premier de la chaîne). `criteria::evaluate`
  compare sans arrondir ; sans exécution terminée, un critère de résultats est « non exécuté ».
- Décision (`recette/decision.rs`) : « Validée » seulement si tout est atteint (`allowed`) ; les
  réserves proposées reprennent les critères manqués et les anomalies ouvertes. `decide` écrit le PV
  `recette/validations/<version>/pv/PV-<PRODUIT>-<VERSION>-NN.pdf` (jamais réécrit) et l'ajoute à
  `Validation.decisions`. `attach` copie le PV signé en `<réf>-signe.<ext>` (refusé si une
  décision plus récente existe) et date la version « validée » sauf pour « Non validée » (Q4).
- PDF écrit à la main (`report/pdf.rs` : Helvetica, WinAnsi, `Flow` qui pagine ; `report/pv.rs`) :
  pas de caractère hors WinAnsi (les seuils s'écrivent en mots). `ARNOD_PV_SORTIE` garde le PDF
  d'un test.
- Commandes `recette_criteria*`, `recette_exit*`, `recette_decide`, `recette_pv_*`
  (`commands/decision.rs`, sélecteurs natifs appelés depuis Rust). Contenu `pv` (`PvTab`, le PV
  rendu en HTML, Q3). Interface : onglet « Critères de sortie » des réglages du projet
  (`ExitCriteriaSettings`), `ExitCriteriaPanel` dans `ValidationTab`, `DecisionDialog`
  (`SharedDialogs`) ; store `decisions`, affichage dans `lib/decision.ts` (pur). Faux cœur :
  `tests/fakeDecisions.ts`.

## Tableau de bord

Référence : `docs/plan-v8.md`, lot B (cas TB1 à TB5, règles R5, R6), écrans 6.7-a, 6.7-b, 6.7-d,
6.5-b bis et 0.4-c.

- Le cœur calcule chaque niveau (`recette/dashboard.rs`, pur sauf la lecture) : produits
  (`products_view` : réussite et couverture de la version en cours, activité récente), un produit
  (`product_view` : versions, état sur chaque environnement de la chaîne), une version sur un
  environnement (`version_view` : exécution retenue, tendance, catégories, exigences par type,
  instables, critères de sortie du lot A, contexte, anomalies ouvertes, échecs avec leur
  historique dans la campagne).
- Catégorie d'un échec (R5, `classify`) : assertion en échec → défaut produit ; erreur réseau
  (`RunItem.network`, posé par le run) → environnement ; autre erreur → défaut de test. Elle est
  écrite dans l'exécution à la fin du run (`ExecutedTest.category`, `cause`, `step`,
  `durationMs`) ; « Changer la catégorie » la réécrit (`camp_files::set_category`,
  `recategorized`). Instables et récurrents (R6, `flaky`) sur les exécutions de la campagne.
- Export (TB5) : `export_doc` donne un `report::doc::Doc` (titre, chiffres, tableaux), écrit en
  HTML autonome ou en PDF (`report/pdf.rs`) ; sélecteur natif appelé depuis Rust
  (`recette_dashboard_export`).
- Interface : un onglet par projet (contenu `dashboard`, `DashboardTab` : fil d'Ariane, « Exporter »
  sous « ⋯ »), niveau gardé par le store `dashboard` ; `DashboardProducts` (6.7-a),
  `DashboardProduct` (6.7-b), `DashboardVersion` (6.5-b bis), `DashboardFailures` (6.7-d) ;
  entrée `DashboardEntry` en tête des sections du projet dès qu'il a des produits. Affichage dans
  `lib/dashboard.ts` (pur). Faux cœur : `tests/fakeDashboard.ts` (vues de la maquette).

## Analyse d'impact

Référence : `docs/plan-v8.md`, lot C (cas IM1 à IM4, règles R7, R8 ; décision Q6), écrans 6.6-a
à 6.6-e et 6.2-d.

- Les tests à revoir vivent dans `recette/a-revoir.yml` (`recette/review.rs`) : des causes
  (`R1`…, exigence ou contrat, date, auteur, ce qui a changé, tests marqués avec leur raison). Une
  exigence enregistrée avec « Oui, ses tests sont à revoir » (`recette_requirement_edit`,
  `review: true`) marque ses tests (`mark_requirement`, l'ancienne version gardée dans la cause).
- Contrat (R8, Q6) : `contract_save` relit le texte d'avant ; si la version change,
  `contract/compare.rs` (pur) compare les deux (paramètres, corps de la requête, réponse de
  succès ; type changé, champ devenu obligatoire hors réponse ou valeur d'énumération retirée :
  cassant) et `tree::transfer::tests_calling` donne les tests qui appellent les opérations
  modifiées ou retirées (`contract_saved`).
- Une marque se lève à la prochaine modification enregistrée du test (`lift_on_save`, appelé par
  `request_save` et `flow_save`) ou par « Toujours valable » (`recette_review_valid`, « Annuler »
  par `recette_review_undo`) ; chaque changement diffuse la portée `recette` (origine vide).
- Couverture (6.6-d) : `req_links::attach_anomalies` (anomalies ouvertes de chaque exigence,
  `RequirementDetail.anomalies`) et `attach_matrix` (dernière exécution terminée de chaque
  environnement de la chaîne ; « validée » : réussie dans la dernière exécution qui a joué ses
  tests).
- Interface : store `review` (affichage dans `lib/review.ts`, pur), contenu `review`
  (`ReviewTab`, 6.6-e), ligne « ⟲ N À revoir » du référentiel (`TreePanel`), ⟲ sur la ligne d'un
  test (`TreeRow`), `ReviewBanner` sous la barre d'un test (6.6-b), `ContractChanges` sous
  celle d'un contrat (6.6-c), bandeau, ancienne version et anomalies dans `RequirementTab` (6.6-a).
  Faux cœur : `tests/fakeReview.ts`.

## Agent

Référence : `docs/plan-v9.md`, lot A (cas AG1 à AG4, règles R1 à R3), écrans 4.10-a à 4.10-e.

- `core/src/agent/` : l'API Messages d'Anthropic appelée par `Network::raw` (proxy et autorités du
  poste ; `client.rs` : `anthropic-version`, repli `fallbacks`, sortie structurée
  `output_config.format` au schéma de `prompt.rs`, `stop_reason` `refusal` et `max_tokens` dits en
  clair). Adresse remplacée par `ARNOD_AGENT_URL` (faux service des e2e : `e2e/fakeClaude.ts`).
  Modèle et effort dans `agent.json` du poste (`prefs.rs`) ; la clé au coffre
  (`arnod-agent:anthropic`), sinon gardée pour la session (`AgentState.key`), jamais dans le projet.
- Génération (`generate.rs`, AG1, AG2) : contexte = opérations choisies (paramètres, exemple de
  corps, réponses), noms des variables de l'environnement (jamais leurs valeurs) et, pour une
  exigence, ses critères. Les propositions (`Generation`, gardées en mémoire) sont relues et
  groupées par opération ou par critère ; rien n'est écrit avant « Créer » (`agent_create` :
  `tree::create_test_from`, adresse `{{baseUrl}}`, étiquettes `version:` et `exig:<ID>#Cn`,
  « Annuler » par `agent_create_undo`). Contenu `agent` (`AgentTab`, 4.10-b et c).
- Analyse (`analyze.rs`, AG3, R1) : la dernière exécution d'une ligne en échec, sans en-têtes
  d'authentification ni cookies, avec l'opération du contrat et l'historique ; catégorie,
  confiance et actions (`fixAssertion` écrit par `agent_fix_assertion`, `anomaly` ouvre la création
  d'une anomalie, `rerun`). `AgentAnalysis` dans le côté droit du run (`RunPanel`).
- Interface : store `agent`, affichage dans `lib/agent.ts` (pur), `AgentGenerateDialog`
  (`SharedDialogs`, depuis le « ⋯ » d'un contrat), « Générer des tests » de `RequirementTab`,
  section « Agent » des préférences (`AgentSection`). Faux cœur : `tests/fakeAgent.ts`.

## Note de qualité

Référence : `docs/plan-v9.md`, lot B (cas NQ1, NQ2), écrans 4.11-a et 4.11-b.

- Le cœur note un test sans l'exécuter (`core/src/quality/`, pur sauf la lecture) : six critères
  (`CriterionId` : code HTTP 20, corps 20, contrat 15, données 15, valeurs en dur 15, durée 15),
  chacun avec ses points, son détail et l'action du point perdu (`Action` : étape, assertion à
  ouvrir, contrat). Note A ≥ 85, B ≥ 65, C ≥ 45, D ≥ 25, sinon E. Une étape n'étant jamais liée,
  « contrat » compte les étapes qui servent une opération d'un contrat du projet
  (`search::path_served`) ; la durée par défaut (5 s) ne vaut que la moitié.
- Commandes `quality_test` et `quality_folder` (dossier : moyenne, répartition A à E, tests
  récursifs). Interface : store `quality` (relu sur `arnod://projet`, portées tree, request,
  contracts), « Qualité » du « ⋯ » d'un test, note comprise (`QualityPanel`), vue « Qualité » de
  `FolderTab` (`FolderQualityView`) ; affichage dans `lib/quality.ts` (pur). Faux cœur :
  `tests/fakeQuality.ts`.

## Tests de sécurité

Référence : `docs/plan-v9.md`, lot C (cas SE1, SE2, règles R5, R6 ; décision Q4), écrans 3.6-a et
3.6-b.

- Le cœur tire les contrôles d'un contrat OpenAPI (`core/src/security/`, `plan` pur) : natures
  fermées `CheckKind` (`noAuth` et `badToken` sur les opérations protégées par `security`, `headers`
  sur les GET, `injection` sur les champs texte du corps et de la requête des POST, PUT, PATCH,
  `idor` sur les GET à paramètre de chemin). Un WSDL est refusé.
- `security::run` (`run.rs`) part de la requête de l'opération (`contract::generate::request_for`,
  authentification héritée du projet, `baseUrl` de l'environnement, sinon le premier serveur) et
  l'envoie par l'établi ; `judge` lit la réponse (R6 : 2xx sans jeton ou sur un identifiant voisin,
  500 ou reflet hors JSON d'une injection, en-tête absent). Un environnement protégé refuse sans
  confirmation dès qu'un contrôle écrit (R5) ; un `id` créé est supprimé après (`cleaned`).
- Résultat gardé sur le poste (`projects/<id>/securite/`, 20 derniers, Q4), jamais dans le projet ;
  export HTML ou PDF par `report::doc` ; un constat devient une anomalie préremplie
  (`ano_files::propose_finding`, `anomalies.startCreateFrom`).
- Commandes `security_plan`, `security_run`, `security_export`, `security_anomaly_proposal`.
  Interface : contenu `security` (`SecurityTab`, ouvert par « Sécurité… » du « ⋯ » d'un contrat), store
  `security`, affichage dans `lib/security.ts`. Faux cœur : `tests/fakeSecurity.ts` ; e2e :
  `e2e/fakeSecure.ts`.

## Tests de charge

Référence : `docs/plan-v9.md`, lot D (cas CH1, CH2, règles R5, R7 ; décision Q4), écrans 5.4-a et
5.4-b.

- Le cœur joue la charge (`core/src/load/`) : chaque utilisateur virtuel joue les étapes requêtes
  du test en boucle avec ses propres variables (`Workbench::play_measured` : `exchange` puis
  `judge`, sans statut, historique ni écriture), montée linéaire (`users_at`), pause entre deux
  tours ; une assertion en échec compte comme une erreur. Une étape qui n'est pas une requête
  refuse la charge (`run::steps`). Un environnement protégé refuse sans confirmation (R5).
- Mesures (R7) : toutes, sans échantillonnage ; médiane, 95e et 99e centiles au rang le plus
  proche (`percentile`), courbes par seconde (`series`), détail par étape, verdict des seuils
  (`judge` : le premier dépassé dit « à partir de N utilisateurs »). Une requête coupée par la fin
  de la durée ou « Arrêter » n'est pas comptée.
- `load::run::Loads` (géré par l'application, `stop_all` à la sortie) tient les charges en cours ;
  l'avancement part chaque seconde par `arnod://charge` (`LoadReport`). Résultat gardé sur le
  poste (`projects/<id>/charge/`, 20 derniers, Q4), jamais dans le projet ; ses réglages
  reviennent à la charge suivante. Export HTML ou PDF par `report::doc`.
- Commandes `load_plan`, `load_start`, `load_stop`, `load_export`. Interface : « Charge… » du menu
  ⋯ d'un test (`TreeRow`), contenu `load` (`LoadTab`, badge CHG), store `load`, affichage dans
  `lib/load.ts` (pur : nombres, courbes). Faux cœur : `tests/fakeLoad.ts`.
