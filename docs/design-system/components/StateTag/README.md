# StateTag

État d'un élément, en pastille, et ses deux proches : `BarFact` (ce qu'il faut savoir, dans une barre)
et `OutcomeBar` (réussies et en échec, à l'échelle).

Source : `src/components/ui/StateTag.vue` et `stateTag.ts`, `BarFact.vue`, `OutcomeBar.vue` (aperçu
statique recopié à la main, styles du code).

## Quand employer lequel

- `StateTag` : l'étape d'un cycle, en un ou deux mots (« prévue », « En correction », « Validée »), dans
  la barre d'une page, un tableau ou une liste.
- `BarFact` : un résultat et son âge, un compte, un environnement (« ✕ 1 en échec · il y a 2 min »). Il
  s'ouvre s'il mène quelque part (`action`).
- `OutcomeBar` : la part de réussies et d'échecs d'un ensemble, toujours à côté des nombres.

## Ce que fournit l'appelant

- `StateTag` : `label` et `tone` : `neutral` (en attente), `current` (en cours), `ok` (acquis), `ko` (en
  défaut). Le ton d'un état se décide à un seul endroit (`STATE_TONES`, `VERDICT_TONES`…), jamais dans
  la page.
- `BarFact` : `text`, `tone` (`ok`, `ko`, `running`, `muted`), `ago`, `short` (sans l'âge, à l'étroit),
  `spoken` (lu à la place du texte), `action` (ce qu'ouvre le clic).
- `OutcomeBar` : `passed`, `failed`, `total`, et `label` si aucun texte voisin ne dit la même chose.

## À éviter

Une couleur sans mot : une pastille a toujours son texte, un résultat sa marque ✓ ou ✕. Deux pastilles du
même ton côte à côte : la seconde est un fait, en texte.
