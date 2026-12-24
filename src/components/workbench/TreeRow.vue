<script setup lang="ts">
/**
 * Ligne de l'arborescence : dossier (repliable) ou requête, avec son menu d'actions. Toutes
 * les lignes suivent la grille de la barre latérale (`--tree-*`, défini par `AppSidebar`) :
 * une colonne de tête (chevron et dossier, ou méthode), puis le nom ; chaque profondeur
 * décale de la largeur du chevron, si bien qu'un enfant s'aligne sur l'icône de son dossier.
 * Pendant un filtre (docs/plan-mvp-d-barre-laterale.md, F2, F3), les dossiers sont dépliés sans
 * changer leur état enregistré, la partie trouvée du nom est surlignée et une requête trouvée
 * par son adresse le dit.
 *
 * Lot H (AC1) : une ligne n'est un arrêt de tabulation que si l'arbre la désigne
 * (`TREE_TAB_STOP`) ; ⋯ n'en est pas un (Maj+F10 ou la touche Menu l'ouvrent). Droite déplie ou
 * va au premier enfant, Gauche replie ou remonte au parent, F2 renomme, Suppr met à la corbeille.
 * DE5 : un nom coupé a son infobulle.
 *
 * Lot E de l'alignement (AM36, AM39, 4.1-a, 5.2-d) : le menu ⋯ d'un dossier suit la maquette
 * (« Dupliquer un test… », « Déplacer vers… ») ; au survol d'un dossier, ▶ lance son run et « + »
 * y crée un test, une requête ou un sous-dossier.
 *
 * Étude des parcours (X6, X7, T1, T8, T14 ; 4.1-a, 4.1-b, 5.2-d) : ▶ aussi sur la ligne d'un test ;
 * le menu ⋯ d'un dossier en sept entrées, « Nouveau ▸ » (test, requête libre, dossier, « Depuis un
 * template ▸ » quand le projet en a) et « Créer un template… » ; une ligne créée ou renommée se
 * nomme sur place (`TREE_NAMING`) ; Ctrl+N sur un test ajoute une étape ; le premier Ctrl+clic ne
 * prend que l'élément cliqué.
 *
 * Glisser partout (GP8, 4.1-a quinquies) : ce qui se glisse vers la recette se fait aussi du menu ⋯,
 * « Couvrir une exigence… » d'un test et « Ajouter à une campagne ▸ » d'un test ou d'un dossier.
 *
 * Créer en glissant (CG4) : un endpoint déposé sur un test y est copié à la fin, sur une étape (de
 * toute nature) juste après elle ; un dépôt qui ne changerait rien est refusé au survol (R7).
 */
import { isToggleClick } from "@/lib/platform";
import { openContextMenu } from "@/lib/contextMenu";
import { computed, inject, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import StatusCount from "@/components/workbench/StatusCount.vue";
import StatusMark from "@/components/workbench/StatusMark.vue";
import { useAddToCampaign } from "@/composables/useAddToCampaign";
import { useGuard } from "@/composables/useGuard";
import { vSpring } from "@/composables/useSpringOpen";
import { countNode, hasVerdict } from "@/lib/status";
import { initial } from "@/lib/sync";
import { highlight, matchedByUrl, type TreeFilter } from "@/lib/treeFilter";
import {
  containsPath,
  currentDrag,
  currentSelectionDrag,
  draggedFolder,
  droppedStep,
  dropMode,
  isFolderDrag,
  isSelectionDrag,
  isStepDrag,
  selectionFits,
  startFolderDrag,
  startRequestDrag,
  startSelectionDrag,
  stepDropMode,
} from "@/lib/requestDrag";
import {
  firstChildItem,
  parentItem,
  STEP_KEY,
  TREE_OPEN_ROW,
  TREE_TAB_STOP,
} from "@/lib/treeKeyboard";
import { TREE_NAMING } from "@/lib/treeNaming";
import { vTitleIfCut } from "@/lib/truncate";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import { useToastStore } from "@/stores/toasts";
import { useSelectionStore } from "@/stores/selection";
import { useTemplatesStore } from "@/stores/templates";
import { useTransferStore } from "@/stores/transfer";
import { useWindowsStore } from "@/stores/windows";
import { useReviewStore } from "@/stores/review";
import { useSyncStore } from "@/stores/sync";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FolderNode } from "@/lib/tree";
import type { TransferTarget, TreeNode, TreeStep } from "@/types/ipc";
import { useFlowsStore } from "@/stores/flows";

const props = defineProps<{
  node: TreeNode;
  depth: number;
  folders: { path: string; name: string }[];
  projectId: string;
  /** Filtre actif du référentiel (lot D), ou `null`. */
  filter?: TreeFilter | null;
}>();

/**
 * Une seule numérotation (4.2-a) : le numéro de l'étape dans le schéma, toutes natures, calculé par
 * le cœur ; il ne se montre pas pendant un filtre, qui ne garde que des requêtes.
 */
const stepNumber = computed(() =>
  props.node.kind === "request" && (props.filter ?? null) === null ? props.node.step : null,
);

/** Fiole d'un test (lot E) : l'icône de la section « Référentiel de tests ». */
/** Chevron de 12 px de la maquette 1.2-h : ouvert vers le bas, fermé vers la droite. */
const CHEVRON_OPEN = "M2.5 4.5 6 8l3.5-3.5";
const CHEVRON_CLOSED = "M4.5 2.5 8 6l-3.5 3.5";
const isTest = computed(() => props.node.kind === "folder" && props.node.test);
// V8 lot C (6.6-b) : ⟲ sur un test à revoir.
const review = useReviewStore();
const toReview = computed(() => isTest.value && review.isMarked(props.projectId, props.node.path));

/**
 * Lignes sous un dossier ouvert. Un test montre toutes ses étapes dans l'ordre du schéma (4.2-a),
 * templates, conditions ou scripts compris, pas seulement ses requêtes ; puis les requêtes qui ne
 * sont pas des étapes (liées à un contrat, illisibles). Pendant un filtre, les requêtes seules.
 */
type ChildEntry =
  { key: string; node: TreeNode } | { key: string; flowStep: TreeStep; number: number };
const childEntries = computed((): ChildEntry[] => {
  if (props.node.kind !== "folder") return [];
  const { children, test, flowSteps } = props.node;
  const filtered = (props.filter ?? null) !== null;
  const requests = children.map((child): ChildEntry => ({ key: child.path, node: child }));
  if (!test || filtered || flowSteps.length === 0) return requests;
  const fileOf = (path: string): string => path.split("/").at(-1) ?? path;
  const shown = new Set<string>();
  const entries: ChildEntry[] = [];
  flowSteps.forEach((flowStep, index) => {
    if (flowStep.kind === "request") {
      const entry = requests.find((e) => "node" in e && fileOf(e.node.path) === flowStep.file);
      if (entry && "node" in entry && !shown.has(entry.key)) {
        shown.add(entry.key);
        entries.push(entry);
      }
      return;
    }
    entries.push({ key: `step:${flowStep.id}`, flowStep, number: index + 1 });
  });
  return [...entries, ...requests.filter((e) => !shown.has(e.key))];
});

const emit = defineEmits<{ action: [id: string, node: TreeNode, target?: string] }>();

const workbench = useWorkbenchStore();
const sync = useSyncStore();
/** V2, lot F (7.1-d, CF4) : collègue qui a changé la requête à la dernière récupération. */
const receivedBy = computed(() =>
  props.node.kind === "request" ? sync.receivedBy(props.projectId, props.node.path) : null,
);
const windows = useWindowsStore();
const tabStop = inject(TREE_TAB_STOP, null);
/** Seul arrêt de tabulation de l'arbre (hors arbre, chaque ligne en est un). */
const isTabStop = computed(() => tabStop === null || tabStop.value === props.node.path);
const menu = useTemplateRef<InstanceType<typeof BaseMenu>>("menu");

const isOpen = computed(
  () =>
    (props.filter ?? null) !== null ||
    !(workbench.trees[props.projectId]?.collapsed ?? []).includes(props.node.path),
);
/** Nom découpé pour le surlignage du filtre (F2). */
const nameParts = computed(() => highlight(props.node.name, props.filter ?? null));
/** Requête retenue par son adresse seulement (F2). */
const byUrl = computed(
  () =>
    props.node.kind === "request" &&
    (props.filter ?? null) !== null &&
    matchedByUrl(props.node, props.filter as TreeFilter),
);
const openRow = inject(TREE_OPEN_ROW, null);
/** Requête, étape, test ou dossier que montre l'onglet actif de cette fenêtre. */
const isSelected = computed(() => openRow?.value === props.node.path);
/** Le test, ou l'utilisation d'un template, a son propre résultat (PA10 de l'accueil du projet). */
const judged = computed(() => hasVerdict(props.node));
/** Dernière exécution de la requête ou du test, sinon compte du dossier (ST1, ST2). */
const status = computed(() =>
  props.node.kind === "request" || judged.value
    ? (workbench.statuses[props.projectId]?.[props.node.path] ?? null)
    : null,
);
const folderCount = computed(() => countNode(props.node, workbench.statuses[props.projectId]));
const dirty = computed(
  () =>
    props.node.kind === "request" && workbench.isDirty(`${props.projectId}::${props.node.path}`),
);

/** « Depuis un template ▸ » (T14) : les templates du projet ; masqué tant qu'il n'y en a pas. */
const templates = useTemplatesStore();
const fromTemplate = computed<MenuItem[]>(() => {
  const found = templates.list(props.projectId);
  return found.length === 0
    ? []
    : [
        {
          id: "from-template",
          label: "Depuis un template",
          children: found.map((t) => ({ id: `use-template:${t.path}`, label: t.name })),
        },
      ];
});

/** Ce qui se crée dans un dossier (« + » au survol, « Nouveau ▸ » du menu ⋯, 4.1-a). */
const newItems = computed<MenuItem[]>(() => [
  { id: "new-test", label: "Nouveau test", shortcut: "Ctrl+N" },
  { id: "new-request", label: "Requête libre" },
  { id: "new-folder", label: "Nouveau dossier", shortcut: "Ctrl+Maj+N" },
  ...fromTemplate.value,
]);

// GP8 : la recette, seulement si le projet montre ses exigences, ses campagnes.
const requirements = useRequirementsStore();
const guard = useGuard();
const toCampaign = useAddToCampaign(
  () => props.projectId,
  () => [props.node.path],
);
const toCampaignItems = computed<MenuItem[]>(() => {
  const entry = toCampaign.entry.value;
  return entry ? [entry] : [];
});
const recetteItems = computed<MenuItem[]>(() => [
  ...(templates.sectionShown(props.projectId, "requirements")
    ? [{ id: "cover", label: "Couvrir une exigence…" }]
    : []),
  ...toCampaignItems.value,
]);

const items = computed<MenuItem[]>(() => {
  const move: MenuItem = {
    id: "move",
    label: "Déplacer vers",
    separatorBefore: true,
    children: [
      { id: "move:", label: "Racine du projet" },
      ...props.folders
        .filter((f) => f.path !== props.node.path && !f.path.startsWith(`${props.node.path}/`))
        .map((f) => ({ id: `move:${f.path}`, label: f.path })),
    ],
  };
  const remove: MenuItem = {
    id: "delete",
    label: "Supprimer",
    tone: "danger",
    separatorBefore: true,
  };
  if (isTest.value) {
    return [
      { id: "add-step", label: "Ajouter une étape" },
      // Une requête nommée s'ajoute aussi, comme dans un dossier (R4 : libellés gardés).
      { id: "new-request", label: "Nouvelle requête" },
      { id: "run", label: "Exécuter le test", separatorBefore: true },
      // V2, lot D (5.3-c) : la même exécution dans un terminal ou une chaîne d'intégration.
      { id: "copy-command", label: "Copier la commande" },
      // V9 lot D (CH1, 5.4-a) : le test joué en boucle par des utilisateurs virtuels.
      { id: "load", label: "Charge…" },
      // T14 : un test devient un template comme un dossier.
      { id: "create-template", label: "Créer un template…" },
      ...inGroup([...businessVersionItems.value, ...recetteItems.value]),
      { id: "rename", label: "Renommer", shortcut: "F2", separatorBefore: true },
      { ...move, separatorBefore: false },
      // Équivalent au clavier du glisser : un autre projet ouvert, ou « Templates ».
      { id: "copy-move-folder", label: "Copier ou déplacer vers…" },
      remove,
    ];
  }
  if (props.node.kind === "folder") {
    // 4.1-a (AM36, X7, T14) : les sept entrées de la maquette ; ▶ sur la ligne exécute.
    const tests = props.node.children.filter(
      (child): child is FolderNode => child.kind === "folder" && child.test,
    );
    return [
      {
        id: "new",
        label: "Nouveau",
        heading: `Dans le dossier « ${props.node.name} »`,
        children: newItems.value,
      },
      {
        id: "duplicate-test",
        label: "Dupliquer un test…",
        disabled: tests.length === 0,
        children: tests.map((test) => ({ id: `duplicate-test:${test.path}`, label: test.name })),
      },
      { id: "rename", label: "Renommer", shortcut: "F2", separatorBefore: true },
      { id: "move-to", label: "Déplacer vers…" },
      { id: "copy-move-folder", label: "Copier ou déplacer vers…" },
      { id: "create-template", label: "Créer un template…" },
      ...toCampaignItems.value,
      { id: "copy-command", label: "Copier la commande" },
      { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
    ];
  }
  return [
    { id: "rename", label: "Renommer", shortcut: "F2" },
    { id: "duplicate", label: "Dupliquer" },
    // Lot J (4.1-g) : vers un dossier, un test, une opération ou un autre projet.
    { id: "copy-move", label: "Copier ou déplacer…" },
    move,
    remove,
  ];
});

/** Des entrées dans un groupe à elles : un trait avant la première. */
function inGroup([first, ...others]: MenuItem[]): MenuItem[] {
  return first ? [{ ...first, separatorBefore: true }, ...others] : [];
}

const recette = useRecetteStore();

/**
 * V7 lot A (Q3) : version métier d'un test. « Version métier » la pose (ou la retire),
 * « Nouvelle version du test » en fait une copie sœur « Nom (v3) » pour la version choisie.
 */
const businessVersionItems = computed<MenuItem[]>(() => {
  const versions = recette
    .products(props.projectId)
    .flatMap((p) => p.versions.map((v) => ({ id: v.id, label: `${p.name} ${v.number}` })));
  if (versions.length === 0) return [];
  return [
    {
      id: "business-version",
      label: "Version métier",
      children: [
        ...versions.map((v) => ({ id: `business-version:${v.id}`, label: v.label })),
        { id: "business-version:", label: "Aucune (première version)" },
      ],
    },
    {
      id: "business-copy",
      label: "Nouvelle version du test",
      children: versions.map((v) => ({ id: `business-copy:${v.id}`, label: v.label })),
    },
  ];
});

function onSelect(id: string): void {
  if (toCampaign.select(id)) return;
  if (id === "cover") {
    guard(() => requirements.startCover(props.projectId, props.node.path));
    return;
  }
  if (id.startsWith("business-version:")) {
    const version = id.slice("business-version:".length);
    const path = props.node.path;
    recette
      .setTestVersion(props.projectId, path, version === "" ? null : version)
      .then(() => {
        toasts.show(
          version === ""
            ? `« ${props.node.name} » vaut pour la première version.`
            : `« ${props.node.name} » est marqué pour cette version métier.`,
        );
      })
      .catch((error: unknown) => {
        toasts.showError(error);
      });
    return;
  }
  if (id.startsWith("business-copy:")) {
    recette
      .newTestVersion(props.projectId, props.node.path, id.slice("business-copy:".length))
      .catch((error: unknown) => {
        toasts.showError(error);
      });
    return;
  }
  if (id.startsWith("move:")) emit("action", "move", props.node, id.slice(5));
  else if (id.startsWith("duplicate-test:"))
    emit("action", "duplicate-test", props.node, id.slice(15));
  else if (id.startsWith("use-template:")) emit("action", "use-template", props.node, id.slice(13));
  else emit("action", id, props.node);
}

// --- Nom saisi sur place (X6) -------------------------------------------------------

const naming = inject(TREE_NAMING, null);
const isNaming = computed(() => naming !== null && naming.path.value === props.node.path);
const draft = ref("");
const field = useTemplateRef<HTMLInputElement>("field");
const namingHintId = useId();

watch(
  isNaming,
  async (on) => {
    if (!on) return;
    draft.value = props.node.name;
    await nextTick();
    field.value?.focus();
    field.value?.select();
    // Les touches de la saisie, sous le champ, restent visibles en bas de la barre latérale.
    document.getElementById(namingHintId)?.scrollIntoView({ block: "nearest" });
  },
  { immediate: true },
);

/** Entrée valide, Échap garde le nom ; aucune touche ne sort du champ (arbre, raccourcis). */
function onNameKeydown(event: KeyboardEvent): void {
  event.stopPropagation();
  if (event.key !== "Enter" && event.key !== "Escape") return;
  event.preventDefault();
  naming?.done(draft.value, event.key === "Enter" ? "enter" : "escape");
}

function onNameBlur(): void {
  if (isNaming.value) naming?.done(draft.value, "blur");
}

// --- Lot J : copier, couper, coller, annuler et glisser ----------------------------

const transfer = useTransferStore();
const toasts = useToastStore();

function parentOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

/**
 * Où va ce qui est collé ou déposé ici : à la fin d'un test, juste après une étape (numérotée dans
 * tout le schéma, R2), dans un dossier ; à côté d'une requête libre.
 */
function destinationHere(): TransferTarget {
  const { node } = props;
  if (node.kind === "request") {
    const parent = parentOf(node.path);
    return node.step === null
      ? { kind: "folder", folder: parent }
      : { kind: "step", test: parent, position: node.step };
  }
  return node.test
    ? { kind: "step", test: node.path, position: Number.MAX_SAFE_INTEGER }
    : { kind: "folder", folder: node.path };
}

async function pasteHere(): Promise<void> {
  try {
    await transfer.paste(props.projectId, destinationHere());
  } catch (caught) {
    toasts.showError(caught);
  }
}

/**
 * Touches de la ligne (AC1) : Droite, Gauche, F2, Suppr, Maj+F10 et la touche Menu ; puis
 * Ctrl+C, Ctrl+X, Ctrl+V et Ctrl+Z (code de la touche, pour l'AZERTY).
 */
function onKeydown(event: KeyboardEvent): void {
  if (onTreeKey(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  onClipboardKey(event);
}

/** Touches de l'arbre propres à la ligne ; `true` si la touche est prise. */
function onTreeKey(event: KeyboardEvent): boolean {
  // AM36 : sur un dossier, Ctrl+N et Ctrl+Maj+N créent dedans (code de la touche, pour l'AZERTY) ;
  // T1 : sur un test, Ctrl+N ajoute une étape.
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.code === "KeyN" &&
    props.node.kind === "folder" &&
    !(isTest.value && event.shiftKey)
  ) {
    emit(
      "action",
      isTest.value ? "add-step" : event.shiftKey ? "new-folder" : "new-test",
      props.node,
    );
    return true;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  const item = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (!item) return false;
  const folder = props.node.kind === "folder";
  // Pendant un filtre, les dossiers restent dépliés (F3) : Droite et Gauche ne font que naviguer.
  const foldable = folder && (props.filter ?? null) === null;
  if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
    menu.value?.open();
    return true;
  }
  if (event.shiftKey) return false;
  switch (event.key) {
    case "ArrowRight":
      if (foldable && !isOpen.value) void workbench.toggleFolder(props.projectId, props.node.path);
      else if (folder) firstChildItem(item)?.focus();
      return true;
    case "ArrowLeft":
      if (foldable && isOpen.value) void workbench.toggleFolder(props.projectId, props.node.path);
      else parentItem(item)?.focus();
      return true;
    case "F2":
      emit("action", "rename", props.node);
      return true;
    case "Delete":
      emit("action", "delete", props.node);
      return true;
    default:
      return false;
  }
}

function onClipboardKey(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
  const node = props.node;
  const source = { projectId: props.projectId, path: node.path, name: node.name };
  if ((event.code === "KeyC" || event.code === "KeyX") && node.kind === "request") {
    transfer.copy(source, event.code === "KeyC" ? "copy" : "move");
  } else if (event.code === "KeyV" && transfer.clipboard) {
    void pasteHere();
  } else if (event.code === "KeyZ" && transfer.last) {
    void transfer.undo().catch(toasts.showError);
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function onDragStart(event: DragEvent): void {
  const node = props.node;
  const source = { projectId: props.projectId, path: node.path, name: node.name };
  // Un dossier ou un test se glisse aussi, vers un dossier de ce projet ou d'un autre projet
  // ouvert, ou vers « Templates » (glisser déplace, Ctrl+glisser copie).
  // La ligne saisie fait partie d'une sélection : toute la sélection part (G8).
  if (picked.value && selection.count > 1 && selection.projectId === props.projectId) {
    startSelectionDrag(event, { projectId: props.projectId, paths: [...selection.paths] });
    return;
  }
  if (node.kind === "folder") startFolderDrag(event, { ...source, template: false });
  else startRequestDrag(event, source);
}

/** Une sélection glissée se dépose dans un dossier ou un test, jamais une utilisation de template. */
const selectionTarget = computed(
  () => props.node.kind === "folder" && props.node.template === null,
);

/** La sélection glissée de cette fenêtre entre-t-elle ici ? */
function fitsSelection(): boolean {
  const chosen = currentSelectionDrag();
  return chosen !== null && selectionFits(chosen, props.projectId, props.node.path);
}

/**
 * Une requête glissée se dépose dans un dossier ou un test, ou sur une étape (après elle) ; jamais
 * dans une utilisation de template, qui ne joue que son template (R6).
 */
const dropTarget = computed(() =>
  props.node.kind === "folder" ? props.node.template === null : props.node.step !== null,
);

/** Déplacée ici, la requête glissée resterait où elle est : sa ligne, ou son dossier (R7). */
function staysHere(event: DragEvent): boolean {
  const source = currentDrag();
  if (source?.projectId !== props.projectId || stepDropMode(event) === "copy") return false;
  const { node } = props;
  return (
    source.path === node.path ||
    (node.kind === "folder" && !node.test && parentOf(source.path) === node.path)
  );
}

/**
 * Un dossier, un test ou un template glissé se dépose sur un dossier : ni dans un test, ni dans
 * une utilisation de template (elle ne joue que son template, le cœur le refuse).
 */
const folderTarget = computed(
  () => props.node.kind === "folder" && !props.node.test && props.node.template === null,
);
const dropping = ref(false);

/**
 * Un dossier glissé de cette fenêtre ne se dépose ni sur lui-même ni dans un de ses
 * sous-dossiers : la ligne le refuse dès le survol, sans surbrillance, et le pointeur dit
 * « interdit » (gestes Apple, G4).
 */
function refusesFolder(event: DragEvent): boolean {
  if (!isFolderDrag(event)) return false;
  const source = currentDrag();
  return (
    source !== null &&
    source.projectId === props.projectId &&
    containsPath(source.path, props.node.path)
  );
}

function onDragOver(event: DragEvent): void {
  if (!event.dataTransfer) return;
  const accepted =
    (dropTarget.value && isStepDrag(event) && !staysHere(event)) ||
    (folderTarget.value && isFolderDrag(event) && !refusesFolder(event)) ||
    (selectionTarget.value && isSelectionDrag(event) && fitsSelection());
  if (!accepted) {
    dropping.value = false;
    return;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = isSelectionDrag(event) ? "move" : stepDropMode(event);
  dropping.value = true;
}

async function onDrop(event: DragEvent): Promise<void> {
  dropping.value = false;
  if (isSelectionDrag(event)) {
    if (!selectionTarget.value || !fitsSelection()) return;
    event.preventDefault();
    try {
      await selection.apply({ kind: "move", target: props.node.path });
    } catch (caught) {
      toasts.showError(caught);
    }
    return;
  }
  const folder = draggedFolder(event);
  if (folder) {
    if (!folderTarget.value) return;
    event.preventDefault();
    // Un dossier ne se dépose ni sur lui-même ni dans un de ses sous-dossiers : venu d'une autre
    // fenêtre, le refus n'a pu se voir au survol, la notification le dit.
    if (folder.projectId === props.projectId && containsPath(folder.path, props.node.path)) {
      toasts.show(`« ${folder.name} » ne se dépose pas dans lui-même ni dans un de ses dossiers.`);
      return;
    }
    try {
      await transfer.moveFolder(folder, props.projectId, props.node.path, dropMode(event));
    } catch (caught) {
      toasts.showError(caught);
    }
    return;
  }
  if (dropTarget.value && !staysHere(event)) await dropRequest(event, destinationHere());
}

/** Dépose la requête, ou l'opération, à sa place ; tout autre glisser est ignoré. */
async function dropRequest(event: DragEvent, destination: TransferTarget): Promise<void> {
  const source = droppedStep(event);
  if (!source) return;
  event.preventDefault();
  try {
    await transfer.drop(source, props.projectId, destination);
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Replié, il se déplie quand on s'y arrête en glissant ; une utilisation de template ne reçoit rien. */
const unfold = computed(() => {
  const { node, projectId } = props;
  if (node.kind !== "folder" || node.template !== null || isOpen.value) return null;
  return () => void workbench.toggleFolder(projectId, node.path);
});

/** Étape qui n'est pas une requête, survolée par une requête glissée : elle se range après elle. */
const stepOver = ref<string | null>(null);

function onStepDragOver(event: DragEvent, flowStep: TreeStep): void {
  if (!event.dataTransfer || !isStepDrag(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = stepDropMode(event);
  stepOver.value = flowStep.id;
}

async function onStepDrop(event: DragEvent, number: number): Promise<void> {
  stepOver.value = null;
  await dropRequest(event, { kind: "step", test: props.node.path, position: number });
}

/**
 * Simple clic : la requête ou le test s'ouvre en aperçu ; double-clic : l'onglet reste
 * (lot F, 1.3-a).
 */
// --- Sélection multiple (4.1-a quater) --------------------------------------------

const selection = useSelectionStore();
const picked = computed(() => selection.has(props.projectId, props.node.path));

const flows = useFlowsStore();
/** Clé d'une étape qui n'est pas une requête, pour l'arrêt de tabulation de l'arbre. */
function stepKey(flowStep: TreeStep): string {
  return `${props.node.path}${STEP_KEY}${flowStep.id}`;
}

/** Une étape porte l'arrêt de tabulation quand elle a eu le focus en dernier (AC1). */
function stepTabIndex(flowStep: TreeStep): number {
  return tabStop?.value === stepKey(flowStep) ? 0 : -1;
}

/** Gauche revient au test ; haut, bas, Début et Fin sont traités par l'arbre (AC1). */
function onStepKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowLeft" || !(event.currentTarget instanceof HTMLElement)) return;
  event.preventDefault();
  parentItem(event.currentTarget)?.focus();
}

/** Une étape qui n'est pas une requête ouvre l'onglet du test, l'étape choisie. */
function openStep(flowStep: TreeStep, preview = true): void {
  if (selection.count > 0) selection.clear();
  flows.select(props.projectId, props.node.path, flowStep.id);
  void workbench.openTest(props.projectId, props.node.path, preview);
}

/** Ligne de l'onglet actif : départ d'une plage (Maj+clic) sans dernier choisi. */
function currentPath(): string | null {
  const row = openRow?.value ?? null;
  const isElement = windows.activeTab?.content.kind !== "folder" && !row?.includes(STEP_KEY);
  return isElement ? row : null;
}

/** Ordre affiché des éléments de l'arborescence, pour une plage (Maj+clic). */
function shownOrder(element: Element): string[] {
  const tree = element.closest('[role="tree"]');
  return Array.from(tree?.querySelectorAll<HTMLElement>("[data-path]") ?? []).map(
    (item) => item.dataset.path ?? "",
  );
}

/**
 * Ctrl+clic ajoute ou retire, Maj+clic prend la plage ; un clic simple vide la sélection. Le
 * premier Ctrl+clic ne prend que l'élément cliqué, pas celui de l'onglet actif (T8).
 */
function onClick(event: MouseEvent): void {
  if (isToggleClick(event)) {
    selection.toggle(props.projectId, props.node.path);
    return;
  }
  if (event.shiftKey && event.currentTarget instanceof Element) {
    selection.range(
      props.projectId,
      props.node.path,
      shownOrder(event.currentTarget),
      currentPath(),
    );
    return;
  }
  if (selection.count > 0) selection.clear();
  activate();
}

/** Au clavier : Ctrl+Espace ajoute ou retire, Maj+Espace prend la plage. */
function onSpace(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    selection.toggle(props.projectId, props.node.path);
  } else if (event.shiftKey && event.currentTarget instanceof Element) {
    event.preventDefault();
    selection.range(
      props.projectId,
      props.node.path,
      shownOrder(event.currentTarget),
      currentPath(),
    );
  }
}

function activate(preview = true): void {
  // Un test s'ouvre dans son onglet ; un dossier, dans sa vue (AM37, Q4) ; leur chevron plie.
  if (isTest.value) void workbench.openTest(props.projectId, props.node.path, preview);
  else if (props.node.kind === "folder")
    void workbench.openFolder(props.projectId, props.node.path, preview);
  else void workbench.openRequest(props.projectId, props.node.path, preview);
}

/** Le chevron plie ou déplie, sauf pendant un filtre, qui garde les dossiers dépliés (F3). */
function toggleFromChevron(): void {
  if ((props.filter ?? null) === null)
    void workbench.toggleFolder(props.projectId, props.node.path);
}
</script>

<template>
  <li role="presentation" class="item">
    <!-- X6 : la ligne en saisie de son nom (création ou renommage), un champ à la place du nom. -->
    <template v-if="isNaming && naming">
      <div
        class="row row--naming"
        :class="{ 'row--folder': node.kind === 'folder' && !isTest }"
        :style="{ '--depth': depth + 2 }"
      >
        <div
          class="row__main"
          role="treeitem"
          aria-selected="true"
          :aria-level="depth + 1"
          :aria-expanded="node.kind === 'folder' ? isOpen : undefined"
          tabindex="-1"
          :data-path="node.path"
        >
          <span v-if="node.kind === 'folder'" class="row__lead" aria-hidden="true">
            <svg class="row__chevron" width="12" height="12" viewBox="0 0 12 12">
              <path :d="isOpen ? CHEVRON_OPEN : CHEVRON_CLOSED" />
            </svg>
          </span>
          <span v-else class="row__lead" aria-hidden="true"></span>
          <input
            ref="field"
            v-model="draft"
            class="row__input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            :aria-label="naming.label.value"
            :aria-describedby="namingHintId"
            :aria-invalid="naming.error.value !== null"
            @keydown="onNameKeydown"
            @blur="onNameBlur"
          />
        </div>
      </div>
      <p :id="namingHintId" class="row__naming" :style="{ '--depth': depth + 2 }">
        <span><b>Entrée</b> : {{ naming.keys.value.enter }}</span>
        <span><b>Échap</b> : {{ naming.keys.value.escape }}</span>
      </p>
      <p
        v-if="naming.error.value"
        class="row__naming row__naming--error"
        role="alert"
        :style="{ '--depth': depth + 2 }"
      >
        {{ naming.error.value }}
      </p>
    </template>
    <div
      v-else
      v-spring="unfold"
      class="row"
      :class="{
        'row--selected': isSelected,
        'row--drop': dropping && node.kind === 'folder',
        'row--drop-after': dropping && node.kind === 'request',
        'row--picked': picked,
        'row--folder': node.kind === 'folder' && !isTest,
      }"
      :style="{ '--depth': depth + 2 }"
      data-context-row
      @contextmenu="openContextMenu"
      @dragover="onDragOver"
      @dragleave="dropping = false"
      @drop="onDrop"
    >
      <button
        type="button"
        class="row__main"
        role="treeitem"
        aria-haspopup="menu"
        :aria-expanded="node.kind === 'folder' ? isOpen : undefined"
        :aria-selected="isSelected || picked"
        :aria-level="depth + 1"
        :tabindex="isTabStop ? 0 : -1"
        :data-path="node.path"
        :draggable="true"
        @dragstart="onDragStart"
        @keydown="onKeydown"
        @click="onClick"
        @keydown.space="onSpace"
        @dblclick="activate(false)"
      >
        <template v-if="node.kind === 'folder'">
          <span class="row__lead" aria-hidden="true">
            <svg
              class="row__chevron"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              @click.stop="toggleFromChevron"
            >
              <path :d="isOpen ? CHEVRON_OPEN : CHEVRON_CLOSED" />
            </svg>
          </span>
          <span v-title-if-cut class="row__name">{{ node.name }}</span>
          <span v-if="toReview" class="row__review" title="À revoir"
            ><span aria-hidden="true">⟲</span><span class="visually-hidden">à revoir</span></span
          >
          <!-- 1.2-h : un test se lit comme une requête, sa marque seule ; un dossier, son compte. -->
          <StatusMark v-if="judged" class="row__status row__count" :status="status" test />
          <StatusCount
            v-else
            class="row__count"
            :count="folderCount"
            :fallback="node.requestCount"
          />
        </template>
        <template v-else>
          <!-- 1.2-h : le référentiel parle métier, ni GET ni POST ; la méthode reste sous les contrats. -->
          <span class="row__lead">
            <span v-if="stepNumber" class="row__step" :aria-label="`Étape ${stepNumber}`">{{
              stepNumber
            }}</span>
          </span>
          <span v-title-if-cut class="row__name"
            ><template v-for="(part, index) in nameParts" :key="index"
              ><mark v-if="part.hit" class="row__hit">{{ part.text }}</mark
              ><template v-else>{{ part.text }}</template></template
            ></span
          >
          <span v-if="byUrl" class="row__via">adresse</span>
          <span class="row__end">
            <span v-if="dirty" class="row__dirty" title="Modifiée, non enregistrée">●</span>
            <span
              v-if="receivedBy"
              class="row__author"
              :title="`Modifiée par ${receivedBy} à la dernière récupération`"
              ><span aria-hidden="true">{{ initial(receivedBy) }}</span
              ><span class="visually-hidden">modifiée par {{ receivedBy }}</span></span
            >
            <span v-if="node.invalid" class="row__invalid" title="Fichier illisible">⚠</span>
            <StatusMark v-if="status" class="row__status" :status="status" />
          </span>
        </template>
      </button>
      <!--
        AM39 (5.2-d) et AM36 : ▶ et « + » au survol d'un dossier ; X7 : ▶ aussi sur un test. Au
        clavier, le menu ⋯ (Maj+F10), ou la vue du dossier et l'onglet du test. Ces boutons sont à la
        souris : pour un lecteur d'écran, un arbre ne contient que ses lignes, et leur menu.
      -->
      <button
        v-if="node.kind === 'folder'"
        type="button"
        class="row__tool"
        tabindex="-1"
        aria-hidden="true"
        :aria-label="
          isTest ? `Exécuter le test ${node.name}` : `Exécuter les tests de ${node.name}`
        "
        :title="isTest ? `Exécuter le test ${node.name}` : `Exécuter les tests de ${node.name}`"
        @click="emit('action', 'run', node)"
      >
        ▶
      </button>
      <template v-if="node.kind === 'folder' && !isTest">
        <BaseMenu
          :items="newItems"
          :label="`Ajouter dans ${node.name}`"
          align="end"
          @select="onSelect"
        >
          <template #trigger="{ attrs }">
            <button
              type="button"
              class="row__tool"
              v-bind="attrs"
              tabindex="-1"
              aria-hidden="true"
              :aria-label="`Ajouter dans ${node.name}`"
              :title="`Ajouter dans ${node.name}`"
            >
              +
            </button>
          </template>
        </BaseMenu>
      </template>
      <BaseMenu
        ref="menu"
        :items="items"
        :label="`Actions pour ${node.name}`"
        align="end"
        @select="onSelect"
        @opened="toCampaign.opened"
      >
        <template #trigger="{ attrs }">
          <!-- Hors de l'ordre de tabulation (AC1) : Maj+F10 ou la touche Menu sur la ligne. -->
          <button
            type="button"
            class="row__more"
            v-bind="attrs"
            data-context-menu
            tabindex="-1"
            aria-hidden="true"
            :aria-label="`Actions pour ${node.name}`"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
    </div>
    <ul
      v-if="node.kind === 'folder' && isOpen"
      role="group"
      class="children"
      :style="{ '--depth': depth + 2 }"
    >
      <template v-for="entry in childEntries" :key="entry.key">
        <TreeRow
          v-if="'node' in entry"
          :node="entry.node"
          :depth="depth + 1"
          :folders="folders"
          :project-id="projectId"
          :filter="filter"
          @action="(id, n, target) => emit('action', id, n, target)"
        />
        <!-- 4.2-a : une étape template, condition, script… a sa ligne, à son numéro. -->
        <li v-else role="presentation" class="item">
          <div
            class="row row--bare"
            :class="{
              'row--selected': openRow === stepKey(entry.flowStep),
              'row--drop-after': stepOver === entry.flowStep.id,
            }"
            :style="{ '--depth': depth + 3 }"
            @dragover="onStepDragOver($event, entry.flowStep)"
            @dragleave="stepOver = null"
            @drop="onStepDrop($event, entry.number)"
          >
            <button
              type="button"
              class="row__main"
              role="treeitem"
              :aria-selected="openRow === stepKey(entry.flowStep)"
              :aria-level="depth + 2"
              :tabindex="stepTabIndex(entry.flowStep)"
              :data-tree-key="stepKey(entry.flowStep)"
              @keydown="onStepKeydown"
              @click="openStep(entry.flowStep)"
              @dblclick="openStep(entry.flowStep, false)"
            >
              <span class="row__lead">
                <span class="row__step" :aria-label="`Étape ${String(entry.number)}`">{{
                  entry.number
                }}</span>
              </span>
              <span v-title-if-cut class="row__name">{{ entry.flowStep.name }}</span>
            </button>
          </div>
        </li>
      </template>
    </ul>
  </li>
</template>

<style scoped>
/* 1.2-h : le même écart de 2 px entre une ligne et ses enfants qu'entre deux lignes. */
.item {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

/* 1.2-h : 28 px de haut, retrait de 20 px par niveau ; un dossier en 600, un test ou une requête
   en 400. */
.row {
  display: flex;
  align-items: center;
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * var(--depth));
  border-radius: var(--radius-md);
}

.row--folder .row__main {
  font-weight: 600;
}

/* Étape qui n'est pas une requête : rien au bout de sa ligne, son nom ne touche pas le bord. */
.row--bare {
  padding-right: var(--tree-gap);
}

.row:hover {
  background: var(--tree-hover);
}

.row--selected,
.row--selected:hover {
  background: var(--color-accent-soft);
}

.row--selected .row__main {
  font-weight: 600;
}

/* 4.1-a quater : élément de la sélection multiple. */
.row--picked {
  background: var(--color-accent-soft);
}

/* Lot J : une requête glissée sera déposée dans ce dossier ou ce test. */
.row--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

/* CG4 : elle se rangera juste après cette étape. */
.row--drop-after {
  box-shadow: 0 2px 0 var(--color-accent);
}

.row__main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--tree-gap);
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-text);
  text-align: left;
  cursor: pointer;
}

.row__main:focus-visible,
.row__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}

/* Colonne de tête (1.2-h) : le chevron d'un dossier ou d'un test, le numéro d'une étape ; ni
   dossier ni fiole. */
.row__lead {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: var(--tree-lead);
  height: var(--tree-lead);
}

.row__chevron {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.row__step {
  font: var(--text-caption) var(--font-mono);
  text-align: center;
  color: var(--color-muted);
}

.row__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row__hit {
  border-radius: var(--radius-sm);
  font-weight: 600;
  color: inherit;
  background: none;
  box-shadow: inset 0 -2px var(--color-accent);
}

/* Requête trouvée par son adresse seulement (F2) : le nom cède sa place en premier. */
.row__via {
  flex: 0 0.2 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  color: var(--color-muted);
  background: var(--color-chip);
}

/* Compte et marque : StatusCount et StatusMark (texte estompé, ✓ ou ✕) ; ne pas les fixer ici. */
.row__count {
  margin-left: auto;
}

.row__end {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 0.375rem;
  margin-left: auto;
}

.row__dirty {
  font-size: var(--text-caption);
}

.row__invalid {
  color: var(--color-danger);
}

/* Pastille de l'auteur d'un changement récupéré (7.1-d) : une initiale, jamais la couleur seule. */
.row__review {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-text);
}

.row__author {
  display: inline-grid;
  place-items: center;
  min-width: 1rem;
  height: 1rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-accent-soft);
}

/*
 * ⋯ au survol et au focus de la ligne (DE5 ; 1.2-h : pas sur la ligne sélectionnée seule) ;
 * caché, il rend sa largeur au nom.
 */
.row__tool,
.row__more {
  height: var(--control-xs);
  flex: none;
  width: 0;
  overflow: hidden;
  border: 0;
  background: none;
  padding: 0.125rem 0;
  color: var(--color-muted);
  cursor: pointer;
  opacity: 0;
}

.row:hover .row__more,
.row:hover .row__tool,
.row:focus-within .row__more,
.row:focus-within .row__tool,
.row__more[aria-expanded="true"],
.row__tool[aria-expanded="true"] {
  width: auto;
  padding-inline: 0.5rem;
  opacity: 1;
}

/* 1.2-h : trait de rattachement des enfants, sous le chevron du dossier ouvert, sur toute leur
   hauteur. */
.children {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.children::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) * var(--depth) + var(--tree-lead) / 2);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

/* X6 (4.1-b) : la ligne en saisie de son nom, champ sur fond accent doux. */
.row--naming {
  background: var(--color-accent-soft);
}

.row__input {
  flex: 1;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0 0.375rem;
  font-size: var(--text-body);
}

/* Touches de la saisie, sous le champ, alignées sur le nom. */
.row__naming {
  display: flex;
  flex-direction: column;
  margin: 0.125rem 0 0.25rem;
  padding-left: calc(
    var(--tree-pad) + var(--tree-indent) * var(--depth) + var(--tree-lead) + var(--tree-gap)
  );
  font-size: var(--text-small);
  color: var(--color-muted);
}

.row__naming b {
  font-weight: 600;
  color: var(--color-text);
}

.row__naming--error {
  color: var(--color-danger);
}
</style>
