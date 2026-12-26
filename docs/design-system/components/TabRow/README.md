# TabRow

Rangée d'onglets : les vues d'un même sujet, une seule montrée. La même sous la barre d'une page, dans
l'envoi et dans la réponse d'une requête, dans une fenêtre.

Source : `src/components/ui/TabRow.vue` et `tabs.ts` (aperçu statique recopié à la main, styles du
code).

## Quand l'employer

- Sous la barre d'une page (`page`) : marge et fond de la page, « Endpoints | Journal » d'un mock.
- Dans un volet : « Paramètres | En-têtes | Corps | Auth » d'une requête.

Les onglets d'une nature ne changent pas selon le contenu : un onglet vide est estompé (`empty`), jamais
retiré.

## Ce que fournit l'appelant

- `v-model` : l'onglet montré ; `label` : le nom de la rangée ; `panel` : l'identifiant de ce qu'elle
  commande.
- `tabs` : `id`, `label` et, au besoin, `count` (un nombre ou un texte court, en pastille), `tone`
  (`ok` ou `ko`, si la pastille porte un résultat), `spoken` (ce que lit un lecteur d'écran à sa place),
  `empty`.
- Ce qui suit les onglets dans le contenu : les faits d'une réponse, un « ⋯ ». À l'étroit, il passe
  sous les onglets d'une page.

## Clavier

Un seul arrêt de tabulation, sur l'onglet montré ; ← et →, Début et Fin changent d'onglet.

## À éviter

- Choisir une valeur ou filtrer une liste : c'est un `SegmentedControl`.
- Une rangée d'onglets écrite à la main : `tests/design-system.spec.ts` la refuse. Seuls les onglets
  d'une fenêtre, qui se ferment et se déplacent, ont leur propre rangée.
