# Plan - Gestes recommandés par Apple

**Version** 1.0 · **Date** 2026-12-17 · **Statut** Livré · **Base** version 0.1.0

Plan de mise en conformité d'Arnod avec les règles de gestes des Human Interface Guidelines
d'Apple. Il respecte les règles de [`CLAUDE.md`](../CLAUDE.md).

Source : analyse du 16 décembre 2026, « Arnod face aux gestes recommandés par Apple » (12 règles
G1 à G12 tirées des pages [Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures),
[Pointing devices](https://developer.apple.com/design/human-interface-guidelines/pointing-devices) et
[Drag and drop](https://developer.apple.com/design/human-interface-guidelines/drag-and-drop)) :
6 règles suivies, 3 en partie, 3 non.

## 1. Objectif

À la fin de ce plan, Arnod :

- ouvre au clic droit le menu ⋯ de toute ligne de la barre latérale (arbre, contrats, endpoints,
  requêtes liées, projets) ;
- refuse un dépôt impossible dès le survol, sans surbrillance et avec le pointeur « interdit » ;
- montre par un trait où une étape glissée va se ranger ;
- glisse d'un coup une sélection multiple ;
- zoome le schéma d'un test au pincement et à Ctrl+molette, autour du pointeur ;
- suit les touches du Mac (Option+glisser copie, Cmd+clic ajoute à la sélection, Ctrl+clic ouvre
  le menu) ;
- annule par Échap le glisser d'un séparateur.

## 2. Maquettes

Aucun écran nouveau : les gestes s'appliquent aux écrans existants (1.2-h, 4.1-a quater, 4.3-a,
4.3-b, 1.4-b).

## 3. Règles

Tout est affichage et geste : rien ne change dans le cœur.

| ID  | Règle                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G2  | Clic secondaire = menu contextuel ; pincement = zoom. Le clic droit d'une ligne ouvre son menu ⋯ (`lib/contextMenu.ts`).                                                        |
| G4  | Un dépôt impossible est refusé au survol : pas de `preventDefault`, donc pointeur « interdit ». Un refus vu seulement au lâcher (glisser venu d'une autre fenêtre) est notifié. |
| G6  | Copie pendant un glisser : Ctrl, Option sous macOS (`dropMode`, `lib/platform.ts`).                                                                                             |
| G8  | La ligne saisie fait partie d'une sélection de plusieurs éléments : toute la sélection part (`SELECTION_DRAG`), déplacée par `tree_batch`, avec « Annuler ».                    |
| G9  | Une étape survolée par un glisser montre un trait d'accent du côté où l'étape glissée viendra.                                                                                  |
| G12 | Échap pendant le glisser d'un séparateur le remet où il était, rien n'est enregistré.                                                                                           |

## 4. Cas d'usage

| ID  | Cas d'usage                        | Écrans       | Comportement attendu                                                                                      | Priorité |
| --- | ---------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------- | -------- |
| GE1 | Clic droit sur une ligne           | 1.2-h        | Le menu ⋯ de la ligne s'ouvre ; la sélection reste.                                                       | Must     |
| GE2 | Dossier glissé dans lui-même       | 4.1-a        | Le sous-dossier ne s'allume pas, pointeur « interdit ».                                                   | Must     |
| GE3 | Étape glissée dans la liste        | 4.3-a        | Trait avant ou après l'étape survolée ; un glisser étranger est refusé, sur la liste comme sur le schéma. | Must     |
| GE4 | Sélection glissée                  | 4.1-a quater | Pastille « N éléments » ; dépôt sur un dossier ou l'en-tête du référentiel du même projet ; « Annuler ».  | Should   |
| GE5 | Zoom du schéma                     | 4.3-b        | Ctrl+molette ou pincement zoome le schéma autour du pointeur, de 40 à 200 %, pas la fenêtre.              | Should   |
| GE6 | Touches du Mac                     | -            | Option+glisser copie, Cmd+clic choisit, Ctrl+clic ouvre le menu.                                          | Could    |
| GE7 | Échap pendant un redimensionnement | 1.4-b        | La séparation revient.                                                                                    | Could    |

## 5. Hors périmètre

- Affichage des raccourcis en ⌘ et ⌥ sous macOS : avec la version macOS, si elle est décidée.
- Pointeurs de butée (« redimensionner à gauche seulement ») : CSS n'en a pas d'équivalent.
- Sélection glissée vers un autre projet ou en copie : une sélection se déplace dans son projet ;
  la copie passe par « Dupliquer » de la barre de sélection.

## 6. Tâches

- [x] T1 Clic droit des lignes (TreeRow, ContractsSection, LinkedRequestRow, SidebarProject).
- [x] T2 Refus au survol d'un dossier dans lui-même ; canevas et liens du schéma, liste des étapes.
- [x] T3 Trait d'insertion de la liste des étapes.
- [x] T4 Sélection glissée (TreeRow, en-tête du référentiel), pastille du nombre.
- [x] T5 Zoom du schéma à Ctrl+molette et au pincement (`zoomFromWheel`).
- [x] T6 Touches du Mac (`isToggleClick`, `dropMode`).
- [x] T7 Échap du séparateur.
- [x] T8 Tests Vitest `tests/gestes.spec.ts` (échouent sans les changements, passent avec).
