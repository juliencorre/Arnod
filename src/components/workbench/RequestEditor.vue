<script setup lang="ts">
/**
 * Page d'une requête (docs/plan-requete-allegee.md, RA1 à RA5, RA10, RA12 ; écrans 5.1-b, 4.2-b,
 * 3.2-a) : la ligne de titre, l'adresse et les alertes sur toute la largeur, puis deux volets,
 * l'envoi à gauche, la réponse à droite (ou dessous, `stacked`). L'onglet de la requête passe la
 * réponse par le créneau `response` ; quand elle a sa propre fenêtre (`alone`), l'envoi prend toute
 * la place et garde les assertions et les variables. Tout se modifie sur place et s'enregistre seul
 * (docs/plan-configuration-endpoint.md, EP1 à EP7).
 *
 * Étape d'un test (`step`, docs/plan-test-une-page.md, PT3, PT6, PT7) : le même éditeur, à droite de
 * la liste des étapes. Son numéro précède son nom, « Envoyer » est en contour (« ▶ Exécuter » du
 * test est le bouton plein), son enchaînement est sous le « ⋯ » de l'envoi. Ce que la barre du test
 * dit déjà (environnement, exigences, « à revoir ») n'est pas répété.
 *
 * Endpoint dans la page de son contrat (`inContract`, docs/plan-contrat-une-page.md, CO3, CO6, CO7) :
 * le même éditeur, sans le nom du contrat ni l'environnement ; « Ajouter à un test ▾ » dans la ligne
 * de titre, « Ouvrir dans un onglet » sous ⋯.
 *
 * - Titre (X1) : ce qui précède le nom (contrat, dossier ou test), le nom modifiable, les
 *   étiquettes ; à droite, seulement ce qui est utile (R7) : l'environnement si la barre latérale
 *   ne le montre pas, « Modifié depuis l'envoi · Revenir », un enregistrement en échec ou suspendu ;
 *   puis ⋯, dont « Copier en cURL » (Ctrl+Maj+C).
 * - Adresse : méthode, adresse, « Envoyer », seul bouton plein (R2). Choisir POST, PUT ou PATCH
 *   ouvre un corps JSON prêt à remplir (RA4).
 * - Onglets de l'envoi : un ensemble fixe par nature (`lib/editorTabs`), le reste sous ⋯ ; l'onglet
 *   choisi est gardé par requête (`editorView`, X9).
 * - Saisie (docs/plan-mvp-b-saisie-curl.md) : variables inconnues soulignées et proposées sous
 *   l'adresse, en-têtes ajoutés à l'envoi listés.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  provide,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import AddToTestMenu from "@/components/contracts/AddToTestMenu.vue";
import StepLinks from "@/components/flow/StepLinks.vue";
import StepOperation from "@/components/flow/StepOperation.vue";
import TeamHistory from "@/components/sync/TeamHistory.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import LockIcon from "@/components/ui/LockIcon.vue";
import type { MenuItem } from "@/components/ui/menu";
import AssertionsEditor from "@/components/workbench/AssertionsEditor.vue";
import AuthEditor from "@/components/workbench/AuthEditor.vue";
import BodyEditor from "@/components/workbench/BodyEditor.vue";
import CookiesSection from "@/components/workbench/CookiesSection.vue";
import CurlWindow from "@/components/workbench/CurlWindow.vue";
import DataEditor from "@/components/workbench/DataEditor.vue";
import DynamicValuesMenu from "@/components/workbench/DynamicValuesMenu.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import GraphqlEditor from "@/components/workbench/GraphqlEditor.vue";
import PairsEditor from "@/components/workbench/PairsEditor.vue";
import SecretNotice from "@/components/workbench/SecretNotice.vue";
import SettingsEditor from "@/components/workbench/SettingsEditor.vue";
import SoapEditor from "@/components/workbench/SoapEditor.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";
import TemplateTransferDialog from "@/components/workbench/TemplateTransferDialog.vue";
import TrialFiling from "@/components/workbench/TrialFiling.vue";
import TrialGeneralize from "@/components/workbench/TrialGeneralize.vue";
import UnknownVariables from "@/components/workbench/UnknownVariables.vue";
import VariablesEditor from "@/components/workbench/VariablesEditor.vue";
import WebsocketEditor from "@/components/workbench/WebsocketEditor.vue";
import { useAddToTest } from "@/composables/useAddToTest";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { useSidebarVisible } from "@/composables/useSidebarVisible";
import { useStepMenu } from "@/composables/useStepMenu";
import { emptyVariant, isBlankBody } from "@/lib/body";
import {
  carriesBody,
  defaultTab,
  editorTabs,
  TAB_LABELS,
  type EditorNature,
  type EditorTab,
} from "@/lib/editorTabs";
import { awaitsOperation, chainLinks, type StepPlace } from "@/lib/flow";
import type { StepSource } from "@/lib/requestDrag";
import { formatCombo } from "@/lib/shortcuts";
import { onTablistKeydown } from "@/lib/tablist";
import { findFolder, testOf } from "@/lib/tree";
import { pathParamNames } from "@/lib/url";
import { KNOWN_VARIABLES, vVariables } from "@/lib/variables";
import { useCatalogStore } from "@/stores/catalog";
import { contractKey, useContractsStore } from "@/stores/contracts";
import { useDatasetsStore } from "@/stores/datasets";
import { useEditorViewStore } from "@/stores/editorView";
import { useFlowsStore } from "@/stores/flows";
import { useInputStore } from "@/stores/input";
import { useInterfaceStore } from "@/stores/interface";
import { useSidebarStore } from "@/stores/sidebar";
import { useSyncStore } from "@/stores/sync";
import { useToastStore } from "@/stores/toasts";
import { useTransferStore } from "@/stores/transfer";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { HttpMethod, Pair, RequestDoc, TreeNode, UnknownVariable } from "@/types/ipc";

const props = defineProps<{
  editorKey: string;
  /** La réponse est sous l'envoi, pas à côté (1.4-j). */
  stacked?: boolean;
  /** La réponse est dans sa propre fenêtre : pas de volet de réponse ici (RA12). */
  alone?: boolean;
  /** Étape montrée par la page de son test ; absente dans l'onglet d'une requête. */
  step?: StepPlace;
  /** Endpoint montré par la page de son contrat. */
  inContract?: boolean;
}>();
defineSlots<{ response?(): unknown }>();
/** Racine de l'éditeur : la liste des valeurs dynamiques écoute ses champs (5.1-h). */
const editorRoot = useTemplateRef<HTMLElement>("editorRoot");

const workbench = useWorkbenchStore();
const shortcuts = useInterfaceStore();
const contracts = useContractsStore();
const catalog = useCatalogStore();
const inputs = useInputStore();
const sidebar = useSidebarStore();
const datasets = useDatasetsStore();
const transfer = useTransferStore();
const editorView = useEditorViewStore();
const flows = useFlowsStore();
const windows = useWindowsStore();
const toasts = useToastStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const sync = useSyncStore();
/** Projet relié à un dépôt : l'onglet « Équipe » montre l'historique (7.1-d). */
const hasTeam = computed(() =>
  editor.value ? Boolean(sync.views[editor.value.projectId]?.remote) : false,
);
const request = computed<RequestDoc | null>(() => editor.value?.draft ?? null);
const folder = computed(() => {
  const path = editor.value?.path ?? "";
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
});
const nodes = computed<TreeNode[]>(() =>
  editor.value ? (workbench.trees[editor.value.projectId]?.nodes ?? []) : [],
);

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const URL_PLACEHOLDER = "{{baseUrl}}/chemin";
const uid = useId();
const ids = {
  method: useId(),
  url: useId(),
  docs: useId(),
  unknown: useId(),
  panel: `${uid}-panel`,
};

// --- Nature et ligne de titre (X1) --------------------------------------------------

/** Une requête liée à un contrat n'est jamais une étape (lot E, R1). */
const nature = computed<EditorNature>(() =>
  request.value?.contract ? "endpoint" : props.step ? "step" : "request",
);
/** La requête d'une attente est rangée dans un test : son dossier s'ouvre d'un clic. */
const inTest = computed(
  () => editor.value !== null && testOf(nodes.value, editor.value.path) !== null,
);

function openFolder(): void {
  if (editor.value) void workbench.openTest(editor.value.projectId, folder.value);
}

/** Nom du dossier qui précède le titre (« Clients › »). */
const folderName = computed(() => {
  if (folder.value === "") return "";
  return (
    findFolder(nodes.value, folder.value)?.name ??
    folder.value.slice(folder.value.lastIndexOf("/") + 1)
  );
});

/** Ce que la page appelle son contenu : « Nom de l'étape », « Actions de la requête Lister… ». */
const subject = computed(() => (props.step ? "l'étape" : "la requête"));
const actionsLabel = computed(() => `Actions de ${subject.value} ${request.value?.name ?? ""}`);

const title = useTemplateRef<InstanceType<typeof EditableTitle>>("title");

/** Renomme par la commande de « Renommer », validé par Entrée ou à la sortie du champ (X1). */
async function renameTo(name: string): Promise<void> {
  const current = editor.value;
  if (!current) return;
  try {
    await workbench.rename(current.projectId, current.path, name);
  } catch (cause) {
    title.value?.reset();
    toasts.showError(cause);
  }
}

/** Page étroite (Q13) : la ligne de titre abrège ce qui précède le nom et ce qui le suit. */
const narrow = useNarrow(() => editorRoot.value, 35);

/**
 * L'environnement se lit déjà sous le projet, dans l'en-tête d'une fenêtre détachée (R7) ou dans la
 * barre du test ou du contrat qui montre la requête.
 */
const { shows } = useSidebarVisible();
const showEnvironment = computed(
  () =>
    editor.value !== null &&
    !props.step &&
    !props.inContract &&
    windows.kind === "main" &&
    !shows(editor.value.projectId),
);

const tagsEditor = useTemplateRef<InstanceType<typeof TagsEditor>>("tagsEditor");

// --- Description (X1) : sous le titre quand elle existe ------------------------------

const describing = ref(false);
const descriptionInput = useTemplateRef<HTMLInputElement>("descriptionInput");
const showDescription = computed(
  () => describing.value || (request.value?.description ?? "").trim() !== "",
);
let descriptionBefore = "";

function rememberDescription(): void {
  descriptionBefore = request.value?.description ?? "";
}

async function addDescription(): Promise<void> {
  describing.value = true;
  await nextTick();
  descriptionInput.value?.focus();
}

function onDescriptionKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    descriptionInput.value?.blur();
  } else if (event.key === "Escape" && request.value) {
    event.preventDefault();
    event.stopPropagation();
    request.value.description = descriptionBefore;
    descriptionInput.value?.blur();
  }
}

// --- Contrat lié (C7) ------------------------------------------------------

const contract = computed(() => {
  const link = request.value?.contract;
  if (!link || !editor.value) return null;
  const summary = contracts.lists[editor.value.projectId]?.find((c) => c.path === link.file);
  return {
    name: summary?.name ?? link.file,
    operation: link.operation,
    file: link.file,
  };
});

/** Ce qui précède le nom ; rien quand la barre du test ou du contrat qui montre la requête le dit. */
const origin = computed<"contract" | "test" | "folder" | null>(() => {
  if (props.step || props.inContract) return null;
  if (contract.value) return "contract";
  if (inTest.value) return "test";
  return folderName.value === "" ? null : "folder";
});

/** La page du contrat s'ouvre sur cet endpoint (CO7). */
function openContract(): void {
  const current = editor.value;
  const link = request.value?.contract;
  if (!link || !current) return;
  const { projectId, path } = current;
  void contracts.show(projectId, link.file, false, { kind: "request", path });
}

/** Délier (R8, S6) : la requête n'est plus vérifiée contre le contrat ; « Annuler » la relie. */
function unlinkContract(): void {
  const current = editor.value;
  const draft = request.value;
  const link = draft?.contract;
  if (!current || !draft || !link) return;
  const { projectId, path, serial } = current;
  delete draft.contract;
  toasts.show(`« ${draft.name} » n'est plus liée au contrat.`, {
    action: {
      label: "Annuler",
      run: async () => {
        // La page du contrat ne la montre plus : son éditeur a pu être oublié.
        const unlinked =
          Object.values(workbench.editors).find((e) => e.serial === serial) ??
          (await workbench.openEditor(projectId, path));
        if (unlinked.draft) unlinked.draft.contract = link;
      },
    },
  });
}

// --- Menu ⋯ : les entrées de la ligne de la barre latérale --------------------------

const MOVE = "move:";

/** Dossiers du projet, pour « Déplacer vers ». */
const folders = computed(() => {
  const found: { path: string; name: string }[] = [];
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      if (node.kind !== "folder") continue;
      found.push({ path: node.path, name: node.name });
      walk(node.children);
    }
  };
  walk(nodes.value);
  return found;
});

/** Place d'une étape : « Monter », « Descendre », « Supprimer l'étape » (PT6). */
const stepMenu = useStepMenu(() =>
  editor.value && props.step
    ? { projectId: editor.value.projectId, test: props.step.test, id: props.step.id }
    : null,
);

const menuItems = computed<MenuItem[]>(() => {
  const draft = request.value;
  if (!draft) return [];
  const items: MenuItem[] = [];
  // R8 : le même premier choix que sur la ligne de l'endpoint (3.2-c).
  if (nature.value === "endpoint" && addToTest.value && !addsInTitle.value)
    items.push(addToTest.value);
  if (props.inContract) items.push({ id: "open", label: "Ouvrir dans un onglet" });
  items.push({
    id: "curl",
    label: "Copier en cURL",
    shortcut: shortcuts.keysOf("copyCurl").map(formatCombo)[0],
  });
  const additions: MenuItem[] = [];
  if (!showDescription.value) additions.push({ id: "describe", label: "Ajouter une description" });
  // La page d'une étape ne montre ses étiquettes que si elle en a (PT3).
  if (props.step) additions.push({ id: "tags", label: "Étiquettes…" });
  items.push(...additions.map((item, index) => ({ ...item, separatorBefore: index === 0 })));
  items.push(
    { id: "rename", label: "Renommer", separatorBefore: true },
    { id: "duplicate", label: "Dupliquer" },
    { id: "copy-move", label: "Copier ou déplacer…" },
  );
  if (nature.value === "endpoint") {
    // Un essai de « Non classés » se range par « Ranger ▾ » (2.2-a) ; un endpoint d'un projet
    // devient un template par son menu (3.2-d).
    if (!inbox.value)
      items.push({
        id: "to-template",
        label: "Transférer vers les templates…",
        separatorBefore: true,
      });
    items.push({ id: "unlink", label: "Délier du contrat", separatorBefore: true });
  } else {
    const moves: MenuItem[] = [
      ...stepMenu.moves.value,
      {
        id: "move",
        label: "Déplacer vers",
        children: [
          { id: MOVE, label: "Racine du projet" },
          ...folders.value.map((f) => ({ id: `${MOVE}${f.path}`, label: f.path })),
        ],
      },
    ];
    items.push(...moves.map((item, index) => ({ ...item, separatorBefore: index === 0 })));
  }
  if (props.step) items.push(...stepMenu.removal.value);
  else
    items.push({
      id: "delete",
      label: "Mettre à la corbeille",
      tone: "danger",
      separatorBefore: true,
    });
  return items;
});

/** Essai de « Non classés » : « Ranger ▾ » dans la ligne de titre (2.2-a). */
const inbox = computed(() => catalog.isInbox(editor.value?.projectId ?? ""));
/** « Transférer vers les templates… », ouvert depuis le menu ⋯ d'un endpoint (3.2-d). */
const templating = ref(false);
/** « Ajouter à un test ▸ » d'un endpoint (3.2-c). */
const { entry: addToTest, select: selectTest } = useAddToTest(() => editor.value?.projectId ?? "");
/** Dans la page du contrat, l'entrée a son bouton dans la ligne de titre, s'il y tient (CO6). */
const addsInTitle = computed(
  () => props.inContract && !narrow.value && nature.value === "endpoint",
);
const stepSource = computed<StepSource>(() => ({
  kind: "request",
  projectId: editor.value?.projectId ?? "",
  path: editor.value?.path ?? "",
  name: request.value?.name ?? "",
  mode: "copy",
}));

function onMenu(id: string): void {
  const current = editor.value;
  const draft = request.value;
  if (!current || !draft) return;
  const { projectId, path } = current;
  if (selectTest(id, stepSource.value)) return;
  if (stepMenu.select(id)) return;
  if (id.startsWith(MOVE)) {
    guard(() => workbench.move(projectId, path, id.slice(MOVE.length)));
    return;
  }
  switch (id) {
    case "curl":
      copyAsCurl();
      break;
    case "describe":
      void addDescription();
      break;
    case "tags":
      void nextTick(() => tagsEditor.value?.start());
      break;
    case "rename":
      void nextTick(() => title.value?.focus());
      break;
    case "open":
      guard(() => workbench.openRequest(projectId, path));
      break;
    case "duplicate":
      guard(() => {
        const page = props.inContract ? draft.contract?.file : undefined;
        return page === undefined
          ? workbench.duplicate(projectId, path)
          : contracts.duplicateShown(contractKey(projectId, page), path);
      });
      break;
    case "copy-move":
      transfer.openDialog({ projectId, path, name: draft.name });
      break;
    case "to-template":
      templating.value = true;
      break;
    case "unlink":
      unlinkContract();
      break;
    case "delete":
      guard(() => workbench.remove(projectId, path, draft.name));
      break;
  }
}

// --- Enregistrement automatique (EP1) : seul ce qui attend se dit (R7, Q4) -----------

const changedSinceSent = computed(() => workbench.isChangedSinceSent(props.editorKey));

/**
 * Ce que la ligne de titre signale, le plus important d'abord : enregistrement en échec, secret en
 * clair qui attend un choix (4.2-c), fichier relu après une modification faite hors d'Arnod (lot I),
 * requête modifiée depuis l'envoi. Rien d'autre : tout s'enregistre seul.
 */
const notice = computed<
  { kind: "error" | "held" | "reloaded"; text: string; title?: string } | { kind: "unsent" } | null
>(() => {
  const current = editor.value;
  if (!current) return null;
  if (current.saveState === "error") {
    return { kind: "error", text: "Non enregistré", title: current.saveError ?? undefined };
  }
  const held = current.secretHold ? inputs.pendingSecrets(props.editorKey)[0] : undefined;
  if (held) return { kind: "held", text: `Non enregistré : choisissez où va le ${held.label}` };
  if (current.reloaded && current.saveState === "saved") {
    return { kind: "reloaded", text: "⟳ Rechargé depuis le disque" };
  }
  return changedSinceSent.value ? { kind: "unsent" } : null;
});

function retrySave(): void {
  void workbench.save(props.editorKey).catch(() => undefined);
}

// --- Paramètres de chemin (EP2, R1) ---------------------------------------------

const pathNames = computed(() => pathParamNames(request.value?.url ?? ""));

function pathParam(name: string): Pair | undefined {
  return request.value?.params.find((p) => p.kind === "path" && p.name === name);
}

function setPathParam(name: string, field: "value" | "description", text: string): void {
  const params = request.value?.params;
  if (!params) return;
  let pair = pathParam(name);
  if (!pair) {
    pair = { name, value: "", enabled: true, kind: "path", description: "" };
    params.unshift(pair);
  }
  pair[field] = text;
}

// --- Saisie : variables connues, inconnues, en-têtes ajoutés (5.1-b ter) ------------

const input = computed(() => inputs.inputs.get(props.editorKey) ?? null);
const known = computed<ReadonlySet<string> | null>(() =>
  input.value ? new Set(input.value.known) : null,
);
provide(KNOWN_VARIABLES, known);
const unknown = computed<UnknownVariable[]>(() => input.value?.unknown ?? []);
/**
 * En-têtes que l'envoi ajoute à ceux de la requête, et ce qui les donne (5.1-b ter) : hérités d'un
 * dossier ou du projet, sauf ceux qu'elle redéfinit ; puis ceux de l'authentification, du corps et
 * du client HTTP.
 */
const added = computed<{ name: string; value: string; source: string | null }[]>(() => {
  const written = new Set(
    request.value?.headers.filter((h) => h.enabled).map((h) => h.name.trim().toLowerCase()),
  );
  const inherited = request.value?.inherited.headers ?? [];
  return [
    ...inherited.filter((h) => !written.has(h.name.trim().toLowerCase())),
    ...(input.value?.added ?? []).map(({ name, value, origin, source }) => ({
      name,
      value,
      source: origin === "client" ? null : origin === "auth" ? (source ?? "Auth") : "Corps",
    })),
  ];
});
const activeEnvironment = computed(() =>
  editor.value ? workbench.activeEnvironment(editor.value.projectId) : null,
);
/** Environnement actif protégé (X8, 3.3-c) : « Envoyer » porte le cadenas et le nomme. */
const protectedEnvironment = computed(() => {
  const view = editor.value ? workbench.environments[editor.value.projectId] : undefined;
  const active = view?.environments.find((env) => env.name === view.active);
  return active?.protected === true ? active.name : null;
});

/** Attente après la dernière frappe avant de relire les variables. */
const INSPECT_MS = 250;
let inspectTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  [
    request,
    activeEnvironment,
    () => editor.value && workbench.environments[editor.value.projectId],
  ],
  () => {
    clearTimeout(inspectTimer);
    inspectTimer = setTimeout(() => {
      void inputs.inspect(props.editorKey);
    }, INSPECT_MS);
  },
  { deep: true, immediate: true },
);
// La même requête dans son onglet et dans la page de son contrat : celle qui se ferme fait oublier ses
// variables, l'autre les relit.
watch(
  () => inputs.inputs.has(props.editorKey),
  (kept) => {
    if (!kept) void inputs.inspect(props.editorKey);
  },
);
onBeforeUnmount(() => {
  clearTimeout(inspectTimer);
  inputs.forget(props.editorKey);
});

// --- Méthode : un corps prêt à remplir (RA4) -----------------------------------------

/** Corps JSON posé par la méthode, et l'onglet d'avant : repris tant que rien n'y est écrit. */
let offered: { key: string; tab: EditorTab } | null = null;

function setMethod(method: HttpMethod): void {
  const draft = request.value;
  if (!draft) return;
  draft.method = method;
  if (carriesBody(method)) {
    if (draft.body.kind !== "none") return;
    offered = { key: props.editorKey, tab: tab.value };
    if (draft.body.variants.length === 0) draft.body.variants.push(emptyVariant());
    draft.body.kind = "json";
    tab.value = "body";
    return;
  }
  // Une méthode sans corps, choisie en parcourant la liste : la requête reste comme avant.
  if (offered?.key === props.editorKey && isBlankBody(draft.body)) {
    draft.body.kind = "none";
    if (tab.value === "body") tab.value = offered.tab;
  }
  offered = null;
}

// --- Copier en cURL (5.1-b quater, RA2) ------------------------------------------------

const curlWindow = useTemplateRef<InstanceType<typeof CurlWindow>>("curlWindow");
const menuButton = useTemplateRef<HTMLButtonElement>("menuButton");

/** Depuis le menu ⋯ ou Ctrl+Maj+C : la commande est copiée, et montrée sous ⋯. */
function copyAsCurl(): void {
  void curlWindow.value?.open(menuButton.value);
}

/**
 * Raccourcis de l'éditeur, d'après les préférences du poste (1.6-f bis) : Ctrl+Maj+C copie la
 * requête en cURL, Ctrl+Entrée l'envoie (par défaut ; code de la touche, pour l'AZERTY).
 */
function onKeydown(event: KeyboardEvent): void {
  if (shortcuts.matches(event, "copyCurl")) {
    event.preventDefault();
    copyAsCurl();
  } else if (shortcuts.matches(event, "send")) {
    event.preventDefault();
    if (!editor.value?.sending) guard(() => workbench.send(props.editorKey));
  }
}

// --- Onglets de l'envoi (RA3, X9) : un ensemble fixe par nature, puis ⋯ -------------------

/** V3 lot A : requête GraphQL (4.5-a). */
const isGraphql = computed(() => request.value?.protocol === "graphql");
/** V3 lot C : connexion WebSocket (4.5-c). */
const isWebsocket = computed(() => request.value?.protocol === "websocket");
/** V5 lot A : requête SOAP (4.3-f), toujours en POST. */
const isSoap = computed(() => request.value?.protocol === "soap");
const protocol = computed(() => request.value?.protocol ?? "http");
const tabSet = computed(() =>
  editorTabs(nature.value, {
    team: hasTeam.value,
    protocol: protocol.value,
    alone: props.alone,
  }),
);
/** L'étape vient d'être insérée dans le schéma. */
const justInserted = computed(
  () =>
    props.step !== undefined &&
    editor.value !== null &&
    flows.inserted[flows.key(editor.value.projectId, props.step.test)] === props.step.id,
);
/** Son enchaînement diffère du plus simple : une autre suite, ou un réglage d'échec à elle. */
const linked = computed(() => {
  const step = props.step;
  const flow = step && editor.value ? flows.draft(editor.value.projectId, step.test) : null;
  const index = flow?.steps.findIndex((s) => s.id === step?.id) ?? -1;
  return (
    flow !== null &&
    (chainLinks(flow, index).length > 0 || flow.steps[index]?.onFailure !== undefined)
  );
});
/** L'onglet ouvert est gardé pour la requête (X9). */
const viewKey = computed(() => props.editorKey);
const tab = computed<EditorTab>({
  get: () => {
    const chosen = editorView.tabOf(viewKey.value);
    const all = [...tabSet.value.shown, ...tabSet.value.more];
    if (chosen !== null && all.includes(chosen)) return chosen;
    // Insérée et pas encore réglée (4.3-b quater) : d'abord ce qu'elle reçoit et où elle mène.
    if (justInserted.value && request.value?.url.trim() === "") return "flow";
    return defaultTab(request.value?.method ?? "GET", protocol.value);
  },
  set: (value) => {
    editorView.setTab(viewKey.value, value);
  },
});
// À défaut d'un choix, l'onglet de la méthode est retenu une fois : changer de méthode ne le
// change pas.
watch(
  [viewKey, () => request.value !== null],
  ([key, loaded]) => {
    if (loaded && editorView.tabOf(key) === null) editorView.setTab(key, tab.value);
  },
  { immediate: true },
);

// Le nombre de cas de « Données » se lit sans ouvrir l'onglet (compteur de ⋯).
watch(
  () => [props.editorKey, request.value?.data?.file] as const,
  ([key, file]) => {
    const current = editor.value;
    if (file !== undefined && current && datasets.sets[key] === undefined) {
      void datasets.load(key, current.projectId, current.path).catch(() => undefined);
    }
  },
  { immediate: true },
);

/** Compteur d'un onglet (en pastille, DE7) ; `undefined` sans nombre à montrer. */
function countOf(id: EditorTab): number | undefined {
  const r = request.value;
  if (!r) return undefined;
  switch (id) {
    case "params":
      return (
        r.params.filter((p) => p.kind === "query" && p.enabled).length + pathNames.value.length
      );
    case "headers":
      return r.headers.filter((h) => h.enabled).length;
    case "assertions":
      return r.assertions.length;
    case "variables":
      return r.extractions.length;
    case "data":
      return datasets.sets[props.editorKey]?.rows.length;
    default:
      return undefined;
  }
}

/** Onglet sans contenu : estompé, jamais retiré (X1). */
function isEmpty(id: EditorTab): boolean {
  const r = request.value;
  if (!r) return false;
  switch (id) {
    case "body":
      return r.body.kind === "none";
    case "query":
      return r.graphql.query.trim() === "";
    case "connection":
      return r.websocket.message.trim() === "" && r.websocket.wait === undefined;
    case "envelope":
      return r.body.kind === "none";
    case "auth":
      return r.auth.type === "none";
    case "assertions":
      return r.assertions.length === 0 && r.contract === undefined;
    case "docs":
      return r.docs.trim() === "";
    case "settings":
      return Object.values(r.settings).every((value) => value === null);
    case "data":
      return r.data === undefined;
    case "flow":
      return !linked.value;
    case "team":
      return false;
    default:
      return (countOf(id) ?? 0) === 0;
  }
}

/** Onglets de la rangée : les fixes, puis la section de ⋯ choisie (4.7-a). */
const rowTabs = computed<EditorTab[]>(() =>
  tabSet.value.more.includes(tab.value) ? [...tabSet.value.shown, tab.value] : tabSet.value.shown,
);
/** Section de ⋯ qui porte un contenu de la requête ; l'historique de l'équipe n'en est pas un. */
function isFilled(id: EditorTab): boolean {
  return id !== "team" && !isEmpty(id);
}
const moreItems = computed<MenuItem[]>(() =>
  tabSet.value.more.map((id) => {
    const count = countOf(id);
    return {
      id,
      label: TAB_LABELS[id],
      detail: count ? String(count) : undefined,
      tag: count === undefined && isFilled(id) ? "rempli" : undefined,
    };
  }),
);
/** ⋯ porte le nombre de ses sections qui ont du contenu, sans celle que la rangée montre (R3). */
const moreFilled = computed(
  () => tabSet.value.more.filter((id) => !rowTabs.value.includes(id) && isFilled(id)).length,
);

function tabElementId(id: EditorTab): string {
  return `${uid}-tab-${id}`;
}

const panel = useTemplateRef<HTMLElement>("panel");
// Un autre onglet se lit depuis son début ; page étroite : la rangée défile, il y reste visible.
watch(
  () => [tab.value, rowTabs.value.length] as const,
  async ([id], [previous]) => {
    await nextTick();
    if (id !== previous && panel.value) panel.value.scrollTop = 0;
    document.getElementById(tabElementId(id))?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  },
);

async function choose(id: string): Promise<void> {
  const next = [...tabSet.value.shown, ...tabSet.value.more].find((t) => t === id);
  if (!next) return;
  tab.value = next;
  await nextTick();
  document.getElementById(tabElementId(next))?.focus();
}

// « Remplacer par une assertion… » du rapport d'import (AM42) : l'onglet « Assertions » s'ouvre,
// ici quand la réponse a sa fenêtre ; `AssertionsEditor` y ajoute la ligne.
watch(
  () => sidebar.assertionFocus,
  (focus) => {
    if (props.alone && focus === props.editorKey) tab.value = "assertions";
  },
  { immediate: true },
);

// --- Curseur dans l'adresse d'une requête nouvelle (4.1-b) ---------------------------------

const urlInput = useTemplateRef<HTMLInputElement>("urlInput");

watch(
  () => [workbench.focusUrl, urlInput.value] as const,
  async ([wanted, input]) => {
    if (wanted !== props.editorKey || !input) return;
    workbench.focusUrl = null;
    await nextTick();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  },
  { immediate: true },
);
</script>

<template>
  <section
    v-if="request"
    ref="editorRoot"
    class="editor"
    :class="{ 'editor--stacked': stacked, 'editor--alone': alone }"
    aria-label="Requête"
    @keydown="onKeydown"
  >
    <!-- Titre pour les lecteurs d'écran : les sections de l'éditeur (h3) ont un parent (DI5). -->
    <h2 class="visually-hidden">
      {{ step ? `Étape ${step.number} : ${request.name}` : `Requête ${request.name}` }}
    </h2>
    <div class="editor__head">
      <!-- Ligne de titre (X1, RA1) : ce qui précède, le nom, les étiquettes ; à droite, ce qui est
           utile, puis ⋯. -->
      <div class="editor__title">
        <span v-if="step" class="editor__number" aria-hidden="true">{{ step.number }}</span>
        <button
          v-else-if="origin === 'contract' && contract"
          type="button"
          class="editor__prefix editor__opener editor__contract"
          :title="`Ouvrir le contrat (${contract.file}) · ${contract.operation}`"
          @click="openContract"
        >
          {{ contract.name }}<span class="visually-hidden"> · {{ contract.operation }}</span>
        </button>
        <button
          v-else-if="origin === 'test'"
          type="button"
          class="editor__prefix editor__opener"
          :title="`Ouvrir le test « ${folderName} »`"
          @click="openFolder"
        >
          {{ folderName }}
        </button>
        <span v-else-if="origin === 'folder'" class="editor__prefix editor__folder" :title="folder">
          {{ folderName }}
        </span>
        <span v-if="origin" class="editor__sep" aria-hidden="true">›</span>
        <EditableTitle
          ref="title"
          class="editor__name"
          :name="request.name"
          :label="`Nom de ${subject}`"
          @commit="renameTo"
        />
        <TagsEditor
          v-if="editor"
          ref="tagsEditor"
          v-model="request.tags"
          class="editor__tags"
          compact
          :quiet="step !== undefined"
          :project-id="editor.projectId"
          :label="`Étiquettes de ${subject}`"
        />
        <span class="editor__spacer" />
        <TrialFiling v-if="inbox && request.contract" :editor-key="editorKey" />
        <!-- X8, R7 : l'environnement, seulement quand la barre latérale ne le montre pas. -->
        <EnvironmentChip
          v-if="editor && showEnvironment"
          :project-id="editor.projectId"
          variant="title"
          :reduced="narrow"
        />
        <!-- Rien quand tout est enregistré (Q4) ; `data-save` garde l'état d'enregistrement. -->
        <div class="editor__state" role="status" :data-save="editor?.saveState ?? 'saved'">
          <p v-if="notice?.kind === 'unsent'" class="editor__notice editor__notice--unsent">
            <span class="editor__dot" aria-hidden="true">●</span>
            <span>{{ narrow ? "Modifié" : "Modifié depuis l'envoi" }}</span>
            <span aria-hidden="true">·</span>
            <button type="button" class="link" @click="workbench.revertToSent(editorKey)">
              Revenir<span class="visually-hidden"> à la version envoyée</span>
            </button>
          </p>
          <p
            v-else-if="notice"
            class="editor__notice"
            :class="`editor__notice--${notice.kind}`"
            :title="notice.title"
          >
            {{ notice.text }}
            <button v-if="notice.kind === 'error'" type="button" class="link" @click="retrySave">
              Réessayer
            </button>
          </p>
        </div>
        <AddToTestMenu v-if="addsInTitle" small :source="stepSource" />
        <BaseMenu :items="menuItems" :label="actionsLabel" align="end" @select="onMenu">
          <template #trigger="{ attrs }">
            <button
              v-bind="attrs"
              ref="menuButton"
              type="button"
              class="editor__menu"
              :aria-label="actionsLabel"
              :title="actionsLabel"
            >
              ⋯
            </button>
          </template>
        </BaseMenu>
        <CurlWindow ref="curlWindow" :editor-key="editorKey" />
      </div>
      <p v-if="showDescription" class="editor__about">
        <input
          ref="descriptionInput"
          v-model="request.description"
          class="editor__description"
          type="text"
          autocomplete="off"
          aria-label="Description de la requête"
          placeholder="Description"
          @focus="rememberDescription"
          @blur="describing = false"
          @keydown="onDescriptionKeydown"
        />
      </p>

      <form class="editor__line" @submit.prevent="workbench.send(editorKey)">
        <span class="editor__address">
          <!-- V3 lot A (4.5-a) : une requête GraphQL part toujours en POST (R5), marquée GQL. -->
          <span v-if="isGraphql" class="editor__method editor__method--gql" title="Requête GraphQL"
            >GQL</span
          >
          <!-- V3 lot C (4.5-c) : une connexion WebSocket, marquée WS, adresse ws:// ou wss://. -->
          <span
            v-else-if="isWebsocket"
            class="editor__method editor__method--gql"
            title="Connexion WebSocket"
            >WS</span
          >
          <!-- V5 lot A (4.3-f) : une requête SOAP part toujours en POST (R3), marquée SOAP. -->
          <span v-else-if="isSoap" class="editor__method editor__method--gql" title="Requête SOAP"
            >SOAP</span
          >
          <template v-else>
            <label :for="ids.method" class="visually-hidden">Méthode</label>
            <select
              :id="ids.method"
              :value="request.method"
              class="editor__method"
              :class="`editor__method--${request.method.toLowerCase()}`"
              @change="setMethod(($event.target as HTMLSelectElement).value as HttpMethod)"
            >
              <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
            </select>
          </template>
          <label :for="ids.url" class="visually-hidden">Adresse</label>
          <input
            :id="ids.url"
            ref="urlInput"
            v-model="request.url"
            v-variables="known"
            class="editor__url"
            type="text"
            spellcheck="false"
            autocomplete="off"
            :placeholder="URL_PLACEHOLDER"
            :aria-describedby="unknown.length > 0 ? ids.unknown : undefined"
          />
        </span>
        <BaseButton v-if="editor?.sending" @click="guard(() => workbench.cancelSend(editorKey))">
          Annuler
        </BaseButton>
        <!-- X8 (3.3-c) : vers un environnement protégé, le cadenas et son nom ; la confirmation
             reste demandée à chaque envoi. -->
        <BaseButton
          v-else
          :variant="step ? 'secondary' : 'primary'"
          type="submit"
          :disabled="request.url.trim() === ''"
          :aria-label="protectedEnvironment ? `Envoyer vers ${protectedEnvironment}` : undefined"
          :title="
            protectedEnvironment
              ? `Envoyer vers ${protectedEnvironment}, environnement protégé`
              : undefined
          "
        >
          <LockIcon v-if="protectedEnvironment" class="editor__lock" />
          <svg
            v-else-if="!isWebsocket"
            width="15"
            height="15"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <path
              d="m2 7 12-5-5 12-1.6-5.4L2 7Zm5.4 1.6L14 2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linejoin="round"
            />
          </svg>
          {{ isWebsocket ? "Connecter" : "Envoyer" }}
        </BaseButton>
      </form>
      <TrialGeneralize :editor-key="editorKey" />
      <!-- PT7 : la requête d'une opération, tant que l'adresse n'est pas écrite ; toujours en SOAP. -->
      <StepOperation
        v-if="step && editor && (isSoap || awaitsOperation(request))"
        :project-id="editor.projectId"
        :test="step.test"
        :step="step.id"
        :soap="isSoap ? request.soap : undefined"
        @filled="urlInput?.focus()"
      />
      <!-- 5.1-b ter (S9) : valeur et portée d'une variable inconnue saisies sur place. -->
      <UnknownVariables
        v-if="unknown.length > 0 && editor"
        :id="ids.unknown"
        :project-id="editor.projectId"
        :environment="input?.environment ?? ''"
        :variables="unknown"
      />
    </div>

    <div class="editor__panes">
      <div class="editor__send" role="group" aria-label="Envoi">
        <!-- R3 : un ensemble fixe par nature, puis ⋯ ; la section choisie dans ⋯ rejoint la rangée.
             Un onglet vide est estompé. -->
        <div class="editor__tabbar">
          <div
            role="tablist"
            aria-label="Sections de la requête"
            class="editor__tabs"
            @keydown="onTablistKeydown"
          >
            <button
              v-for="t in rowTabs"
              :id="tabElementId(t)"
              :key="t"
              type="button"
              role="tab"
              class="editor__tab"
              :class="{ 'editor__tab--empty': tab !== t && isEmpty(t) }"
              :aria-selected="tab === t"
              :aria-controls="ids.panel"
              :tabindex="tab === t ? 0 : -1"
              @click="tab = t"
            >
              {{ TAB_LABELS[t] }}
              <span v-if="countOf(t)" class="editor__badge">{{ countOf(t) }}</span>
            </button>
          </div>
          <BaseMenu :items="moreItems" label="Autres sections de la requête" @select="choose">
            <template #trigger="{ attrs }">
              <button
                v-bind="attrs"
                type="button"
                class="editor__more"
                :aria-label="
                  moreFilled > 0
                    ? `Plus de sections, dont ${moreFilled} avec du contenu`
                    : 'Plus de sections'
                "
                title="Plus de sections"
              >
                ⋯
                <span v-if="moreFilled > 0" class="editor__badge" aria-hidden="true">{{
                  moreFilled
                }}</span>
              </button>
            </template>
          </BaseMenu>
        </div>

        <div
          :id="ids.panel"
          ref="panel"
          role="tabpanel"
          :aria-labelledby="tabElementId(tab)"
          class="editor__panel"
        >
          <div v-if="tab === 'params'" class="stack">
            <PairsEditor
              v-model="request.params"
              kind="query"
              label="Paramètres de requête"
              text-format="query"
            />
            <!-- X3 : seulement si l'adresse en contient. -->
            <template v-if="pathNames.length > 0">
              <h3 class="caption">Paramètres de chemin</h3>
              <div v-for="name in pathNames" :key="name" class="path-param">
                <span class="path-param__name"><span aria-hidden="true">{ }</span> {{ name }}</span>
                <input
                  v-variables="known"
                  class="path-param__input"
                  type="text"
                  spellcheck="false"
                  :value="pathParam(name)?.value ?? ''"
                  :aria-label="`Valeur de ${name}`"
                  placeholder="Valeur"
                  @input="setPathParam(name, 'value', ($event.target as HTMLInputElement).value)"
                />
                <input
                  class="path-param__input path-param__description"
                  type="text"
                  :value="pathParam(name)?.description ?? ''"
                  :aria-label="`Description de ${name}`"
                  placeholder="Description"
                  @input="
                    setPathParam(name, 'description', ($event.target as HTMLInputElement).value)
                  "
                />
              </div>
            </template>
          </div>

          <WebsocketEditor
            v-else-if="tab === 'connection'"
            v-model="request.websocket"
            v-model:extractions="request.extractions"
          />

          <SoapEditor
            v-else-if="tab === 'envelope'"
            v-model="request.soap"
            v-model:body="request.body"
            :project-id="editor?.projectId"
            @auth="tab = 'auth'"
          />

          <GraphqlEditor
            v-else-if="tab === 'query' && editor"
            v-model="request.graphql"
            :editor-key="editorKey"
            :project-id="editor.projectId"
            :url="request.url"
          />

          <BodyEditor
            v-else-if="tab === 'body'"
            v-model="request.body"
            :project-id="editor?.projectId"
          />

          <div v-else-if="tab === 'headers'" class="stack">
            <PairsEditor
              v-model="request.headers"
              label="En-têtes de cette requête"
              text-format="header"
            />
            <template v-if="added.length > 0">
              <h3
                class="caption"
                title="Un en-tête du même nom saisi plus haut le remplace, sauf celui de l'onglet Auth."
              >
                Ajoutés à l'envoi <span class="caption__count">{{ added.length }}</span>
              </h3>
              <ul class="added" aria-label="En-têtes ajoutés à l'envoi">
                <li v-for="h in added" :key="h.name" class="added__row">
                  <code class="added__name">{{ h.name }}</code>
                  <span class="added__value"
                    ><code>{{ h.value }}</code>
                    <span v-if="h.source" class="added__source">{{ h.source }}</span></span
                  >
                </li>
              </ul>
            </template>
            <!-- Lot H (3.4-g) : cookies gardés de l'environnement pour cet hôte. -->
            <CookiesSection :editor-key="editorKey" />
          </div>

          <div v-else-if="tab === 'auth'" class="stack">
            <AuthEditor
              v-if="isSoap"
              v-model="request.auth"
              v-model:security="request.soap.security"
              :inherited="request.inherited"
              :project-id="editor?.projectId"
            />
            <AuthEditor
              v-else
              v-model="request.auth"
              :inherited="request.inherited"
              :project-id="editor?.projectId"
            />
            <!-- Lot K (4.2-c) : secret saisi en clair, proposé en variable locale. -->
            <SecretNotice :editor-key="editorKey" />
          </div>

          <div v-else-if="tab === 'docs'" class="stack editor__docs-pane">
            <label class="caption" :for="ids.docs">Documentation, en Markdown</label>
            <textarea :id="ids.docs" v-model="request.docs" class="editor__docs" />
          </div>

          <SettingsEditor
            v-else-if="tab === 'settings'"
            v-model="request.settings"
            :inherited="request.inherited.settings"
          />

          <VariablesEditor v-else-if="tab === 'variables'" :editor-key="editorKey" />

          <TeamHistory
            v-else-if="tab === 'team' && editor"
            :project-id="editor.projectId"
            :path="editor.path"
          />

          <DataEditor v-else-if="tab === 'data'" :editor-key="editorKey" />

          <StepLinks
            v-else-if="tab === 'flow' && step && editor"
            :project-id="editor.projectId"
            :path="step.test"
            :step="step.id"
            inputs
          />

          <AssertionsEditor v-else :editor-key="editorKey" />

          <p v-if="request.preserved.length > 0" class="editor__preserved" role="note">
            Conservé dans le fichier sans être modifié par Arnod :
            {{ request.preserved.join(", ") }}.
          </p>
        </div>
      </div>
      <div v-if="!alone" class="editor__receive" role="group" aria-label="Réponse">
        <slot name="response" />
      </div>
    </div>

    <TemplateTransferDialog
      v-if="templating"
      open
      :editor-key="editorKey"
      @close="templating = false"
    />
    <DynamicValuesMenu
      :root="editorRoot"
      :variables="input?.variables ?? []"
      :step="nature === 'step'"
    />
  </section>
</template>

<style scoped>
/*
 * Une page (RA1) : la tête (titre, adresse, alertes) garde sa hauteur, les volets prennent le reste
 * et défilent chacun pour soi. Une zone trop petite pour eux défile en entier.
 */
.editor {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.editor__head {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 0.625rem;
  padding: 0.625rem 1.25rem 0.75rem;
}

/*
 * Ligne de titre (X1) : ce qui précède le nom, le nom, les étiquettes, puis à droite ce qui est
 * utile et ⋯. Une seule rangée : le nom et les étiquettes se coupent les premiers.
 */
.editor__title {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  min-height: var(--control-md);
}

.editor__prefix {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 12rem;
  overflow: hidden;
  font-size: var(--text-body);
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--color-muted);
}

/* Le numéro de l'étape, celui de sa ligne dans la liste. */
.editor__number {
  flex: none;
  min-width: 0.625rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}

.editor__opener {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-body);
  background: none;
  cursor: pointer;
}

.editor__opener:hover {
  color: var(--color-text);
}

.editor__sep {
  flex: none;
  color: var(--color-muted);
}

.editor__name {
  flex: 0 1 auto;
  min-width: 4rem;
}

/* Rien devant le nom : son texte s'aligne sur l'adresse, au-delà de la marge intérieure du champ. */
.editor__name:first-child {
  margin-left: calc(-0.25rem - 1px);
}

.editor__tags {
  flex: 0 10 auto;
  min-width: 1.75rem;
  padding: 0.1875rem;
  overflow-x: auto;
  scrollbar-width: thin;
}

.editor__spacer {
  flex: 1 1 0;
}

.editor__state {
  flex: none;
  min-width: 0;
}

.editor__notice {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  white-space: nowrap;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.editor__notice--error {
  color: var(--color-danger);
}

.editor__notice--held,
.editor__notice--unsent {
  color: var(--color-link);
}

.editor__dot {
  font-size: var(--text-caption);
}

.editor__menu,
.editor__more {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

/* Le glyphe s'aligne sur le bord droit de la page. */
.editor__menu {
  margin-right: -0.375rem;
}

:is(.editor__menu, .editor__more):is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

/* La description, sous le titre quand elle existe : un clic la modifie. */
.editor__about {
  margin: -0.375rem 0 0 -0.25rem;
}

.editor__description {
  box-sizing: border-box;
  width: 100%;
  min-height: 1.5rem;
  padding: 0.125rem 0.25rem;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  background-color: transparent;
}

.editor__description:hover {
  border-color: var(--color-border);
}

.editor__description:focus {
  border-color: var(--color-focus);
  outline: none;
  color: var(--color-text);
  background-color: var(--color-surface);
}

/* Zone étroite (jusqu'à 280 px, Z4) : le bouton passe sous l'adresse. */
.editor__line {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.editor__docs,
.path-param__input {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

/* La méthode et l'adresse forment un seul champ, à la hauteur d'« Envoyer » (5.1-b). */
.editor__address {
  display: flex;
  flex: 1 1 12rem;
  min-width: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.editor__method,
.editor__url {
  box-sizing: border-box;
  min-height: calc(var(--control-md) - 2px);
  border: 0;
  font: inherit;
  color: var(--color-text);
}

.editor__method {
  flex: none;
  padding-block: 0;
  padding-right: 1.75rem;
  border-right: 1px solid var(--color-border);
  border-radius: var(--radius-md) 0 0 var(--radius-md);
  font: 600 var(--text-body) var(--font-mono);
  background-color: var(--color-sidebar);
}

.editor__method--get {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.editor__method--post,
.editor__method--put,
.editor__method--patch {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.editor__method--delete {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

/* V3 lot A : marque GQL d'une requête GraphQL, à la place de la méthode. */
.editor__method--gql {
  display: inline-flex;
  align-items: center;
  padding: 0 0.75rem;
  color: var(--color-family-data-text);
  background-color: var(--color-family-data-bg);
}

.editor__url {
  flex: 1;
  width: 100%;
  min-width: 0;
  padding: 0 0.625rem;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  font-family: var(--font-mono);
  font-size: var(--text-body);
  background-color: var(--color-surface);
}

.editor__lock {
  margin-right: -0.125rem;
}

/* Les deux volets : côte à côte, ou l'un sous l'autre ; chacun défile seul. */
.editor__panes {
  display: grid;
  flex: 1 1 0;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-height: 18rem;
}

.editor--stacked .editor__panes {
  grid-template-rows: fit-content(50%) minmax(14rem, 1fr);
  grid-template-columns: minmax(0, 1fr);
}

.editor--alone .editor__panes {
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}

.editor__send,
.editor__receive {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 0 1.25rem;
}

.editor__receive {
  border-left: 1px solid var(--color-border);
}

.editor--stacked .editor__receive {
  border-top: 1px solid var(--color-border);
  border-left: 0;
}

/* Les onglets et ⋯ sur une rangée ; volet étroit : les onglets défilent. */
.editor__tabbar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.editor__tabs {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  gap: 0.8125rem;
  min-width: 0;
  margin-inline: -0.25rem;
  padding-inline: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
}

.editor__tabs::-webkit-scrollbar {
  display: none;
}

/*
 * Material : un onglet se souligne quand il est choisi, sans fond. Le trait a la largeur du texte ;
 * le contour de focus passe à 4 px de lui.
 */
.editor__tab {
  flex: none;
  min-height: 2.25rem;
  margin-inline: -0.25rem;
  padding: 0 0.25rem;
  white-space: nowrap;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  cursor: pointer;
}

.editor__tab:hover {
  color: var(--color-text);
}

/* Un onglet vide est estompé par sa couleur, jamais retiré (X1). */
.editor__tab--empty {
  color: var(--color-subtle);
}

.editor__tab[aria-selected="true"] {
  font-weight: 600;
  color: var(--color-text);
  background: linear-gradient(var(--color-accent), var(--color-accent)) content-box no-repeat
    bottom / 100% 2px;
}

.editor__badge {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  background: var(--color-chip);
}

/* Le contenu défile jusqu'aux bords du volet, qui laisse la place des contours de focus. */
.editor__panel {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-height: 0;
  margin-inline: -1.25rem;
  padding: 0.75rem 1.25rem 0.875rem;
  overflow: auto;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.path-param {
  display: grid;
  grid-template-columns: minmax(6rem, auto) minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.path-param__name {
  font: 600 var(--text-body) var(--font-mono);
}

.path-param__input {
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-body);
}

.path-param__description {
  grid-column: 2;
  font-family: inherit;
  font-size: var(--text-small);
}

/* En-têtes hérités et ajoutés à l'envoi : lus, pas modifiables ici. */
.caption {
  margin: 0.25rem 0 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.caption__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  background: var(--color-chip);
}

/* Les colonnes de `PairsEditor` : la case, le nom, la valeur, le retrait. */
.added {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.added__row {
  display: grid;
  grid-template-columns: 1rem minmax(0, 2fr) minmax(0, 3fr) 1.5rem;
  gap: 0.5rem;
  align-items: baseline;
}

.added__name {
  grid-column: 2;
  padding-left: 0.5rem;
}

.added__value {
  padding-left: 0.5rem;
}

.added__name,
.added__value code {
  min-width: 0;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
}

.added__source {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  background-color: var(--color-chip);
}

/* Un texte long occupe le volet. */
.editor__docs-pane {
  flex: 1;
}

.editor__docs {
  flex: 1;
  min-height: 12rem;
  font: var(--text-body) var(--font-mono);
  resize: none;
}

.editor__preserved {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

:is(
  .editor__docs,
  .path-param__input,
  .editor__more,
  .editor__menu,
  .editor__opener,
  .link
):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

/* Méthode et adresse dans un même cadre : le contour reste dedans. */
.editor__tab:focus-visible,
:is(.editor__method, .editor__url):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
