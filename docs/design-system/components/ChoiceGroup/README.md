# ChoiceGroup

Choix dont chaque réponse s'explique : une question, des boutons radio, une phrase sous chaque réponse
quand elle a une conséquence.

Source : `src/components/ui/ChoiceGroup.vue` et `choice.ts` (aperçu statique recopié à la main, styles
du code).

## Quand l'employer

- Une décision d'une fenêtre : où ranger un import, ce que devient un test, comment finir une exigence.
- En cartes (`cards`) quand les réponses sont des choses à reconnaître : un outil, un thème.

| Le choix                                       | Contrôle                        |
| ---------------------------------------------- | ------------------------------- |
| Quelques mots, se comprend seul                | `SegmentedControl`              |
| Demande une phrase, ou un champ de plus        | `ChoiceGroup`                   |
| Beaucoup d'éléments (dossiers, tests, projets) | `ChoiceList`, avec son filtre   |
| Beaucoup de valeurs connues                    | Liste déroulante (voir `Field`) |

## Ce que fournit l'appelant

- `v-model` : la réponse choisie, `null` tant qu'il n'y en a pas.
- `label` : la question ; `title` l'écrit comme le titre d'un groupe de réglages, `hideLabel` la réserve
  aux lecteurs d'écran quand un titre voisin la pose déjà.
- `options` : `id`, `label`, `hint` (ce que la réponse entraîne, ou pourquoi elle est impossible),
  `mono` (une adresse, un nom de fichier), `disabled`.
- Emplacements : `option` remplace le texte d'une réponse, `more` ajoute sous la réponse choisie ce
  qu'elle demande (un nom, un dossier).

## Clavier

Des boutons radio natifs : ↑ et ↓ changent de réponse, Tab passe au contrôle suivant.

## À éviter

- Une question qui n'a qu'une réponse possible : elle ne se pose pas.
- Une réponse déjà choisie quand elle ne se rattrape pas : rien n'est coché.
- Un cadre noir ou bleu : la carte choisie a le bord `color-accent` et le fond `color-accent-soft`.
