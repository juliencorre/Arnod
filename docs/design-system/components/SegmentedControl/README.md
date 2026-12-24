# SegmentedControl

Choix court : quelques réponses d'un ou deux mots, toutes visibles, une seule choisie.

Source : `src/components/ui/SegmentedControl.vue` (aperçu statique recopié à la main, styles du
code).

## Quand l'employer

- Changer la partie montrée d'un bloc : « Corps | En-têtes 4 » d'une réponse.
- Choisir une valeur en ligne : « Partagée | Locale » d'une variable, « Hérité | Oui | Non » d'un réglage.
- Filtrer une liste : « Tous | Échecs | Lents » d'un run, les états d'un référentiel avec leur nombre.

## Ce que fournit l'appelant

- `v-model` : l'identifiant de l'option choisie, ou `null` tant que rien ne l'est.
- `label` : le nom du groupe, pour les lecteurs d'écran.
- `options` : `id`, `label` et, au besoin, `count` (écrit après le libellé), `title` (infobulle, quand le
  libellé ne dit pas tout), `color` (pastille d'un workspace).
- `buttons` : des boutons au lieu de boutons radio, quand le choix agit aussitôt (ouvrir un fichier,
  convertir des données) : les flèches ne doivent pas l'actionner.

## Clavier

Des boutons radio natifs, masqués à l'œil : ← → (ou ↑ ↓) changent de valeur, Tab passe au contrôle
suivant. L'option choisie est en graisse 600 sur fond `color-surface` : jamais la couleur seule.

## À éviter

- Des réponses qui demandent une phrase : `ChoiceGroup` ; beaucoup de réponses, ou des noms longs : une
  liste déroulante. Une rangée se replie sur deux lignes à l'étroit, elle ne se coupe pas.
- Passer d'une vue à l'autre d'une page : ce sont des onglets (`TabRow`).
