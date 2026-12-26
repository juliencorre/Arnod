/**
 * Propriétés des composants d'Arnod, pour documentation : les composants sont écrits en Vue
 * (src/components/), les aperçus de ce design system sont des rendus statiques.
 */

/** Provenance d'une page (pageBar.ts) : un dossier, un produit, la section de la barre latérale. */
export interface PageCrumb {
  label: string;
  /** Ouvre ce parent ; sans elle, un simple texte. */
  open?: () => void;
  /** Infobulle, si elle dit plus que le nom (le chemin entier d'un dossier). */
  title?: string;
}

/**
 * Barre d'une page (PageBar.vue). Emplacements `facts`, `actions`, `help` et `main` ; événements
 * `rename` et `menu` ; `rename()` et `reset()` pour le titre.
 */
export interface PageBarProps {
  /** Identifiant du titre, pour `aria-labelledby` de la page. */
  titleId: string;
  title: string;
  /** Par défaut `h2` ; `h1` pour une vue qui occupe toute la fenêtre. */
  heading?: "h1" | "h2";
  /** Le titre se renomme sur place : nom accessible du champ. */
  editable?: string;
  /** Infobulle du titre, si elle dit plus que lui. */
  hint?: string;
  /** Identifiant devant le titre (« EX-PAI-012 »). */
  code?: string;
  crumbs?: readonly PageCrumb[];
  /** Commandes du « ⋯ », « Supprimer » en dernier ; sans elles, pas de « ⋯ ». */
  menu?: MenuItem[];
  menuLabel?: string;
  helpLabel?: string;
}

/** Onglet d'une rangée (tabs.ts). */
export interface RowTab {
  id: string;
  label: string;
  /** Dans une pastille : un nombre, ou un texte court (« ✕ 1 »). */
  count?: number | string;
  /** Résultat que porte la pastille. */
  tone?: "ok" | "ko";
  /** Lu à la place de la pastille par un lecteur d'écran. */
  spoken?: string;
  /** Rien dedans : l'onglet est estompé, sauf quand il est choisi. */
  empty?: boolean;
}

/** Rangée d'onglets (TabRow.vue). Onglet montré par `v-model` ; ce qui suit dans le contenu. */
export interface TabRowProps {
  modelValue: string;
  /** Nom de la rangée, pour les lecteurs d'écran. */
  label: string;
  tabs: readonly RowTab[];
  /** Sous la barre d'une page : sa marge et son fond. */
  page?: boolean;
  /** Identifiant de ce que la rangée commande. */
  panel?: string;
}

/** Bouton (BaseButton.vue). Libellé dans le contenu. */
export interface ButtonProps {
  /** Par défaut `secondary`. Un seul `primary` par vue. */
  variant?: "primary" | "secondary" | "danger" | "link";
  /** Par défaut `button`. */
  type?: "button" | "submit";
  disabled?: boolean;
  /** Dans une ligne de titre, une barre d'outils ou une liste : hauteur `control-sm`. */
  small?: boolean;
}

/** Bouton qui ouvre un menu (MenuButton.vue) : « Filtrer ▾ ». Événement `select`. */
export interface MenuButtonProps {
  label: string;
  items: MenuItem[];
  /** Nom pour un lecteur d'écran, s'il en dit plus ; il commence par `label`. */
  spoken?: string;
  /** Par défaut `secondary`. */
  variant?: "primary" | "secondary" | "link";
  small?: boolean;
  align?: "start" | "end";
  disabled?: boolean;
}

/**
 * Action et ses variantes (SplitButton.vue) : « + Étape », puis « ▾ ». Événements `press` et `select` ;
 * l'emplacement `picker` remplace le menu par une palette (événement `pick`).
 */
export interface SplitButtonProps {
  label: string;
  /** Nom du second bouton (« Choisir une autre nature d'étape »). */
  other: string;
  items?: MenuItem[];
  /** Par défaut `secondary`. */
  variant?: "primary" | "secondary";
  /** La palette de `picker` est ouverte. */
  picking?: boolean;
}

/** « ⋯ » (MoreMenu.vue). Événement `select`. */
export interface MoreMenuProps {
  items: MenuItem[];
  /** Nom du menu, et du bouton sans `spoken`. */
  label: string;
  /** Infobulle, si elle en dit moins que `label`. */
  hint?: string;
  /** Nom du bouton pour un lecteur d'écran, s'il en dit plus que `label`. */
  spoken?: string;
  align?: "start" | "end";
  /** Options cochées, en pastille. */
  count?: number;
  /** Aligné sur le bord droit de sa ligne. */
  edge?: boolean;
}

/** Commande sans libellé (IconButton.vue). */
export interface IconButtonProps {
  icon: "copy" | "filter";
  label: string;
  /** Infobulle, si elle en dit plus que `label` (un raccourci). */
  hint?: string;
  /** Ce qu'elle ouvre est montré. */
  pressed?: boolean;
}

/** Aide à la demande (HelpButton.vue). Texte dans le contenu. */
export interface HelpButtonProps {
  /** Par défaut « Aide sur cette page ». */
  label?: string;
}

/** État d'un élément (StateTag.vue). */
export interface StateTagProps {
  label: string;
  /** En attente, en cours, acquis, en défaut. */
  tone: "neutral" | "current" | "ok" | "ko";
}

/** Fait d'une barre (BarFact.vue). Événement `open` avec `action`. */
export interface BarFactProps {
  text: string;
  tone?: "ok" | "ko" | "running" | "muted";
  /** Âge du résultat (« il y a 2 min »), masqué par `short`. */
  ago?: string;
  short?: boolean;
  /** Ce qu'ouvre le clic. */
  action?: string;
  /** Lu à la place du texte par un lecteur d'écran. */
  spoken?: string;
}

/** Réussies et en échec, à l'échelle (OutcomeBar.vue). */
export interface OutcomeBarProps {
  passed: number;
  failed?: number;
  total: number;
  /** Si aucun texte voisin ne dit la même chose. */
  label?: string;
}

/** Champ de recherche (SearchInput.vue). Texte par `v-model` ; Échap le vide. */
export interface SearchInputProps {
  modelValue: string;
  /** Nom accessible, repris comme texte indicatif. */
  label: string;
  placeholder?: string;
}

/** Segment d'un choix court (choice.ts). */
export interface Segment {
  id: string;
  label: string;
  /** Écrit après le libellé (« En-têtes 4 »). */
  count?: number | string;
  /** Infobulle, quand le libellé ne dit pas tout. */
  title?: string;
  /** Couleur d'un workspace, avant son nom. */
  color?: ColorDotProps["color"];
}

/** Choix court (SegmentedControl.vue). Option choisie par `v-model`. */
export interface SegmentedControlProps {
  /** `null` tant que rien n'est choisi. */
  modelValue: string | null;
  /** Nom du groupe, pour les lecteurs d'écran. */
  label: string;
  options: readonly Segment[];
  /** Des boutons au lieu de boutons radio : le choix agit aussitôt, les flèches ne l'actionnent pas. */
  buttons?: boolean;
}

/** Réponse d'un choix expliqué (choice.ts). */
export interface ChoiceOption {
  id: string;
  label: string;
  /** Ce que la réponse entraîne ; d'une réponse impossible, pourquoi. */
  hint?: string;
  /** Le libellé est une adresse ou un nom de fichier. */
  mono?: boolean;
  disabled?: boolean;
}

/**
 * Choix expliqué (ChoiceGroup.vue). Réponse par `v-model`. Emplacements `option` (texte d'une réponse)
 * et `more` (ce que demande la réponse choisie).
 */
export interface ChoiceGroupProps {
  modelValue: string | null;
  /** La question. */
  label: string;
  /** La question est déjà posée par un titre voisin : lue, pas montrée. */
  hideLabel?: boolean;
  /** Écrite comme le titre d'un groupe de réglages. */
  title?: boolean;
  options: readonly ChoiceOption[];
  /** En cartes, côte à côte : un outil, un thème. */
  cards?: boolean;
}

/** Entrée d'un menu (menu.ts). */
export interface MenuItem {
  id: string;
  label: string;
  /** Seconde ligne, en `color-muted`. */
  hint?: string;
  /** Mention après le libellé, en `color-link` (« protégé »). */
  tag?: string;
  /** Valeur en police à chasse fixe, à droite. */
  detail?: string;
  shortcut?: string;
  /** Couleur d'un nuancier (valeur CSS, en général `var(--color-ws-…)`). */
  swatch?: string;
  /** Choix : ✓ quand vrai. */
  checked?: boolean;
  tone?: "danger";
  disabled?: boolean;
  separatorBefore?: boolean;
  children?: MenuItem[];
}

/** Menu (BaseMenu.vue). Déclencheur dans l'emplacement `trigger`. */
export interface MenuProps {
  items: MenuItem[];
  /** Nom accessible du menu. */
  label: string;
  /** En-tête, au-dessus des entrées. */
  heading?: string;
}

/** Fenêtre modale (BaseDialog.vue). Contenu par défaut, boutons dans `footer`, événement `close`. */
export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  /** 46 rem au lieu de 36 rem. */
  wide?: boolean;
}

/** Notification (store `toasts`, affichée par ToastHost.vue). */
export interface Toast {
  message: string;
  tone: "info" | "error";
  action?: { label: string };
}

/** En-tête d'une section de la barre latérale (SectionHeading.vue). Actions dans le contenu. */
export interface SectionHeadingProps {
  icon:
    | "requests"
    | "contracts"
    | "dashboard"
    | "products"
    | "requirements"
    | "mocks"
    | "templates"
    | "tests"
    | "suites"
    | "campaigns"
    | "anomalies";
  title: string;
  /** Masqué à zéro. */
  count?: number;
}

/** Pastille de workspace (ColorDot.vue). */
export interface ColorDotProps {
  color: "gray" | "orange" | "blue" | "green" | "purple" | "red" | "yellow" | "teal";
  /** Par défaut `md`. */
  size?: "sm" | "md";
}

/** Marque de la dernière exécution (StatusMark.vue). Rien si jamais exécutée. */
export interface StatusMarkProps {
  /** `at` : fin de l'exécution, en millisecondes depuis l'époque Unix. */
  status?: { passed: boolean; at: number };
}

/** Pastille de nature d'étape (NaturePill.vue). */
export interface NaturePillProps {
  family: "calls" | "data" | "messages" | "jobs" | "interface" | "code" | "files";
  /** Nom de la nature (« REST »). */
  name: string;
  /** Par défaut `sm`. */
  size?: "sm" | "md";
}

/** Liste « nom, valeur » (FactsList.vue). Marque facultative après la valeur dans le contenu. */
export interface FactsListProps {
  facts: readonly (readonly [name: string, value: string])[];
}
