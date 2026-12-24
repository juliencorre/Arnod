# SuggestInput

Champ de texte qui propose les noms déjà connus : on écrit ce qu'on veut, un nom connu se reprend au
lieu de se retaper. Avec lui, `TagsField` (étiquettes choisies, en pastilles) et la liste des deux,
`SuggestList`.

Source : `src/components/ui/SuggestInput.vue`, `TagsField.vue` et `SuggestList.vue` (aperçu statique
recopié à la main, styles du code).

## Quand employer lequel

- `SuggestInput` : un nom, connu ou nouveau (le produit et la version d'une campagne). Quand seul un nom
  connu est permis, c'est une liste déroulante ou `ChoiceList`.
- `TagsField` : plusieurs étiquettes parmi celles du projet. Il choisit et n'en crée pas ; celles d'une
  requête ou d'un dossier s'écrivent avec `TagsEditor`.

## Ce que fournit l'appelant

- `SuggestInput` : `id` (son `<label for>`), `listLabel`, `names`, `v-model`. « ▾ » ne paraît que s'il y a
  un autre nom à choisir.
- `TagsField` : `label`, `counts` (étiquettes et leur nombre), `unit`, `v-model`.
- `invalid` et `describedby` : la valeur refusée et le message écrit dessous.

## Clavier

Taper montre les noms qui répondent, ↓ les montre tous ; Entrée prend celui qui est choisi, sinon elle
valide le formulaire ; Échap referme la liste avant la fenêtre. « ▾ » n'est qu'à la souris, le double
de ↓. Dans `TagsField`, une virgule ajoute aussi, ⌫ retire la dernière pastille.
