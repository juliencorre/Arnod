# SegmentedControl

Choix segmenté : deux ou trois vues d'un même contenu, une seule montrée, ou deux valeurs d'un
réglage.

Source : `src/components/ui/SegmentedControl.vue` (aperçu statique recopié à la main, styles du
code).

## Quand l'employer

- Changer de vue sans changer de sujet : « Corps | En-têtes 4 » d'une réponse.
- Choisir une valeur parmi deux ou trois, en ligne : « Partagée | Locale » d'une variable.

## Ce que fournit l'appelant

- `v-model` : l'identifiant de l'option choisie.
- `label` : le nom du groupe, pour les lecteurs d'écran.
- `options` : `id`, `label` et, au besoin, `count`, écrit après le libellé.

## Clavier

Des boutons radio natifs, masqués à l'œil : ← → (ou ↑ ↓) changent de valeur, Tab passe au contrôle
suivant. L'option choisie est en graisse 600 sur fond `color-surface` : jamais la couleur seule.

## À éviter

- Plus de trois options, ou des libellés longs : préférer une liste déroulante.
- Passer d'une section à une autre : ce sont des onglets.
