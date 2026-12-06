# Contribuer à Arnod

Merci de l'intérêt que vous portez à Arnod ! Que vous corrigiez une faute de frappe, signaliez un
bug ou ajoutiez une fonctionnalité, votre aide est la bienvenue. Ce guide vous mène de zéro à une
première pull request.

> English speakers: contributions in English are welcome (issues, pull requests, discussions).
> The code, comments and UI are in French; do not let that stop you, maintainers will help.

En participant, vous acceptez le [code de conduite](CODE_OF_CONDUCT.md).

## Trouver quoi faire

- Les issues étiquetées
  [`good first issue`](https://github.com/juliencorre/Arnod/labels/good%20first%20issue) sont
  choisies pour un premier pas : petites, bien délimitées.
- Les issues [`help wanted`](https://github.com/juliencorre/Arnod/labels/help%20wanted) cherchent
  quelqu'un, sans être forcément petites.
- Une idée ou une question ? Ouvrez une
  [discussion](https://github.com/juliencorre/Arnod/discussions) avant d'écrire du code : cela
  évite un travail qui ne serait pas fusionné.
- Commentez l'issue qui vous intéresse pour dire que vous la prenez.

## Signaler un bug ou proposer une fonctionnalité

Utilisez les [modèles d'issue](https://github.com/juliencorre/Arnod/issues/new/choose). Un bon
signalement donne la version d'Arnod, le système, les étapes pour reproduire, le résultat attendu et
le résultat obtenu. **Une faille de sécurité ne se signale pas dans une issue publique** : voir
[SECURITY.md](SECURITY.md).

## Installer l'environnement (5 minutes)

Prérequis : Node.js 22.23.4+ (ou 24.22.1+, 26.12.1+), Rust stable 1.90+, et sous Linux les
dépendances système (voir la section « Prérequis » du [README](README.md#prérequis)).

```sh
git clone https://github.com/juliencorre/Arnod.git
cd Arnod
npm ci
npm run tauri dev      # l'application, avec rechargement à chaud de l'interface
```

Pour travailler sur l'interface sans lancer Tauri, l'application tourne aussi dans un navigateur
sur un faux cœur : `node scripts/apercu.mjs` (voir `tests/apercu/`).

## Comprendre le projet

- [`CLAUDE.md`](CLAUDE.md) décrit l'architecture et les règles (le nom vient de l'assistant qui
  aide à écrire le code ; le contenu vaut pour tout le monde). À retenir :
  - **le frontend ne contient aucune logique métier** : les composants Vue appellent des
    commandes Rust typées, par `src/lib/ipc.ts` uniquement ;
  - le travail vit dans le cœur Rust sans Tauri, `src-tauri/core/` ;
  - tout fichier de projet écrit respecte le schéma [OpenCollection](https://spec.opencollection.com).
- [`docs/`](docs/README.md) rassemble les plans et études ; le design system est dans
  `docs/design-system/`.
- Texte d'interface, commentaires et messages sont en **français**.

## Le cycle d'une contribution

1. **Forkez** le dépôt et créez une branche depuis `Develop` (branche par défaut) : `feat/ma-fonctionnalite`,
   `fix/mon-bug`, `docs/…`.
2. **Un changement non trivial commence par un plan** court, rédigé à partir de
   [`docs/modele-plan.md`](docs/modele-plan.md) (pour une petite correction, passez directement
   au code).
3. **Écrivez le code et ses tests** :
   - Rust : règles testées dans `cargo test` (vrais dossiers temporaires pour le stockage) ;
   - interface : Vitest avec le faux cœur `tests/fakeCore.ts`, composants interactifs testés au
     clavier ;
   - changement visible : un parcours e2e (`e2e/`), voir [`e2e/README.md`](e2e/README.md) ;
   - un bug se corrige avec un test qui échoue avant et passe après.
4. **Vérifiez** : `npm run check` doit passer. Il lance format, lint, typecheck, Vitest,
   `cargo fmt`, `clippy -D warnings` et `cargo test`.
5. **Commitez en [Conventional Commits](https://www.conventionalcommits.org/fr/)** :
   `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `ci:`, `chore:`. Le titre de la pull request
   suit la même forme (la CI le vérifie).
6. **Ouvrez la pull request** vers `Develop` en remplissant le modèle. Si l'interface change, joignez
   des captures en thème clair et sombre.
7. Un mainteneur relit. Répondez aux remarques par de nouveaux commits ; la fusion se fait en
   « squash ».

## Règles de code

- TypeScript strict, pas de `any`, imports de types par `import type`, alias `@/`.
- Rust : pas de `unwrap()` hors tests ; les commandes renvoient `Result<T, CommandError>`.
- Couleurs, tailles de texte, rayons et hauteurs viennent des variables de `src/styles.css`
  (`var(--color-*)`, `--text-*`…), jamais d'une valeur écrite en dur.
- Pas de nouveau plugin Tauri ni de nouvelle permission sans besoin explicite et discussion
  préalable.
- Contraintes à ne pas casser : installation sans droits administrateur, CSP stricte, installeur
  Windows < 15 Mo, vérification TLS jamais désactivable.

## Utiliser un assistant d'IA

C'est accepté, et le dépôt est lui-même écrit avec Claude Code. Vous restez responsable de ce que
vous proposez : relisez, testez, comprenez chaque ligne avant d'ouvrir la pull request.

## Licence

En contribuant, vous acceptez que votre contribution soit publiée sous [licence MIT](LICENSE).
