# FactsList

Liste « nom, valeur » en lecture seule : le nom estompé, la valeur à lire, un trait par ligne.

Source : `src/components/ui/FactsList.vue` (aperçu statique recopié à la main, styles du code).

## Quand l'employer

Montrer des couples techniques, en police à chasse fixe : en-têtes reçus ou envoyés, valeurs d'un
cas, en-têtes d'un envoi de l'historique. Pour des couples à modifier, employer un tableau de
champs.

## Ce que fournit l'appelant

- `facts` : les couples, dans l'ordre d'affichage.
- L'emplacement par défaut, au besoin, reçoit le couple (`fact`) et ajoute une marque après sa
  valeur (« gardé » pour un cookie).

## Accessibilité

Une vraie liste de descriptions (`dl`, `dt`, `dd`) : chaque valeur est lue avec son nom.
