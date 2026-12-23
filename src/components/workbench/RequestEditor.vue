<script setup lang="ts">
/**
 * Éditeur d'un endpoint (docs/plan-configuration-endpoint.md, EP1 à EP7) : tout se modifie sur
 * place et s'enregistre seul. Ligne de titre, adresse, puis la requête par onglets, comme dans
 * Bruno.
 *
 * Saisie (docs/plan-mvp-b-saisie-curl.md) : variables inconnues soulignées et signalées sous
 * l'adresse, un nombre ou un point par onglet rempli, en-têtes ajoutés à l'envoi listés,
 * `</>` et Ctrl+Maj+C pour copier la requête en cURL.
 *
 * Étude des parcours (X1, X8, X9, § 12 ; écrans 5.1-b, 4.2-b bis, 3.2-a) : le nom est le titre,
 * modifiable sur place et renommé par la commande de « Renommer » (Entrée ou sortie du champ) ;
 * le dossier, le contrat ou la barre des étapes le précède en petit ; la ligne de titre porte les
 * étiquettes, la pastille d'environnement, l'état d'enregistrement (ou « Modifié depuis l'envoi »)
 * et le menu ⋯. La description, si elle existe, suit sur une ligne. Les onglets forment un
 * ensemble fixe par nature, le reste dans « Plus ▾ » ; l'onglet choisi est gardé par onglet de
 * zone (`editorView`).
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import CoversField from "@/components/recette/CoversField.vue";
import ReviewBanner from "@/components/review/ReviewBanner.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import LockIcon from "@/components/ui/LockIcon.vue";
import type { MenuItem } from "@/components/ui/menu";
import AssertionsEditor from "@/components/workbench/AssertionsEditor.vue";
import DataEditor from "@/components/workbench/DataEditor.vue";
import CookiesSection from "@/components/workbench/CookiesSection.vue";
import AuthEditor from "@/components/workbench/AuthEditor.vue";
import SecretNotice from "@/components/workbench/SecretNotice.vue";
import BodyEditor from "@/components/workbench/BodyEditor.vue";
import GraphqlEditor from "@/components/workbench/GraphqlEditor.vue";
import SoapEditor from "@/components/workbench/SoapEditor.vue";
import WebsocketEditor from "@/components/workbench/WebsocketEditor.vue";
import DynamicValuesMenu from "@/components/workbench/DynamicValuesMenu.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import PairsEditor from "@/components/workbench/PairsEditor.vue";
import SettingsEditor from "@/components/workbench/SettingsEditor.vue";
import StepBar from "@/components/workbench/StepBar.vue";
import TrialGeneralize from "@/components/workbench/TrialGeneralize.vue";
import UnknownVariables from "@/components/workbench/UnknownVariables.vue";
import TeamHistory from "@/components/sync/TeamHistory.vue";
import TemplateTransferDialog from "@/components/workbench/TemplateTransferDialog.vue";
import TrialFiling from "@/components/workbench/TrialFiling.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";
import VariablesEditor from "@/components/workbench/VariablesEditor.vue";
import { useAddToTest } from "@/composables/useAddToTest";
import { useGuard } from "@/composables/useGuard";
import { manualAssertion } from "@/lib/assertions";
import {
  defaultTab,
  editorTabs,
  TAB_LABELS,
  type EditorNature,
  type EditorTab,
} from "@/lib/editorTabs";
import { onTablistKeydown } from "@/lib/tablist";
import { findFolder, testOf } from "@/lib/tree";
import { pathParamNames } from "@/lib/url";
import { KNOWN_VARIABLES, vVariables } from "@/lib/variables";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useEditorViewStore } from "@/stores/editorView";
import { useInputStore } from "@/stores/input";
import { useInterfaceStore } from "@/stores/interface";
import { useDatasetsStore } from "@/stores/datasets";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useSyncStore } from "@/stores/sync";
import { useTransferStore } from "@/stores/transfer";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type {
  CurlCopy,
  HttpMethod,
  Pair,
  RequestDoc,
  TreeNode,
  UnknownVariable,
} from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();
defineSlots<{
  /** Actions propres à la requête dans la ligne de titre, avant la pastille (« Ranger ▾ »). */
  actions?(): unknown;
}>();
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
const toasts = useToastStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const sync = useSyncStore();
/** Projet relié à un dépôt : l'onglet « Équipe » montre l'historique (7.1-d). */
const linked = computed(() =>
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

/** Étape d'un test : la barre des étapes devient la ligne de titre (§ 12). */
const stepTest = computed(() =>
  editor.value === null ? null : (testOf(nodes.value, editor.value.path)?.path ?? null),
);
const isStep = computed(
  () => editor.value !== null && testOf(nodes.value, editor.value.path) !== null,
);
/** Une requête liée à un contrat n'est jamais une étape (lot E, R1). */
const nature = computed<EditorNature>(() =>
  request.value?.contract ? "endpoint" : isStep.value ? "step" : "request",
);

/** Nom du dossier qui précède le titre (« Clients › »). */
const folderName = computed(() => {
  if (folder.value === "") return "";
  return (
    findFolder(nodes.value, folder.value)?.name ??
    folder.value.slice(folder.value.lastIndexOf("/") + 1)
  );
});

const title = useTemplateRef<InstanceType<typeof EditableTitle>>("title");

/** Renomme par la commande de « Renommer », validé par Entrée ou à la sortie du champ (X1). */
async function renameTo(name: string): Promise<void> {
  const current = editor.value;
  if (!current) return;
  try {
    const next = await workbench.rename(current.projectId, current.path, name);
    editorView.move(props.editorKey, requestKey(current.projectId, next));
  } catch (cause) {
    title.value?.reset();
    toasts.showError(cause);
  }
}

/** Éditeur étroit (Q13) : la pastille d'environnement se réduit au carré de couleur. */
const NARROW_REM = 35;
const narrow = ref(false);
const compactStatus = ref(false);
let observer: ResizeObserver | null = null;
onMounted(() => {
  if (typeof ResizeObserver === "undefined") return;
  observer = new ResizeObserver((entries) => {
    const width = entries[0]?.contentRect.width;
    if (width === undefined || width <= 0) return;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    narrow.value = width < NARROW_REM * rem;
    compactStatus.value = width < 32 * rem;
  });
  watch(
    editorRoot,
    (root, previous) => {
      if (previous) observer?.unobserve(previous);
      if (root) observer?.observe(root);
    },
    { immediate: true },
  );
});
onBeforeUnmount(() => observer?.disconnect());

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

function openContract(): void {
  const link = request.value?.contract;
  if (link && editor.value) void contracts.show(editor.value.projectId, link.file);
}

/** Délier (R8, S6) : la requête n'est plus vérifiée contre le contrat ; « Annuler » la relie. */
function unlinkContract(): void {
  const draft = request.value;
  const link = draft?.contract;
  if (!draft || !link) return;
  delete draft.contract;
  toasts.show(`« ${draft.name} » n'est plus liée au contrat.`, {
    action: {
      label: "Annuler",
      run: () => {
        const current = editor.value?.draft;
        if (current) current.contract = link;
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

const menuItems = computed<MenuItem[]>(() => {
  const draft = request.value;
  if (!draft) return [];
  const items: MenuItem[] = [];
  // R8 : le même premier choix que sur la ligne de l'endpoint (3.2-c).
  if (nature.value === "endpoint" && addToTest.value) items.push(addToTest.value);
  const apart = items.length > 0;
  if (!showDescription.value)
    items.push({ id: "describe", label: "Ajouter une description", separatorBefore: apart });
  if (nature.value === "step") items.push({ id: "add-step", label: "Ajouter une étape" });
  items.push(
    { id: "rename", label: "Renommer", separatorBefore: items.length > 0 },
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
    items.push({
      id: "move",
      label: "Déplacer vers",
      separatorBefore: true,
      children: [
        { id: MOVE, label: "Racine du projet" },
        ...folders.value.map((f) => ({ id: `${MOVE}${f.path}`, label: f.path })),
      ],
    });
  }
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

function onMenu(id: string): void {
  const current = editor.value;
  const draft = request.value;
  if (!current || !draft) return;
  const { projectId, path } = current;
  if (selectTest(id, { kind: "request", projectId, path, name: draft.name, mode: "copy" })) return;
  if (id.startsWith(MOVE)) {
    guard(() => workbench.move(projectId, path, id.slice(MOVE.length)));
    return;
  }
  switch (id) {
    case "describe":
      void addDescription();
      break;
    case "add-step":
      guard(() => workbench.addStep(projectId, folder.value));
      break;
    case "rename":
      void nextTick(() => title.value?.focus());
      break;
    case "duplicate":
      guard(() => workbench.duplicate(projectId, path));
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

// --- Enregistrement automatique (EP1) -------------------------------------------

const saveLabel = computed(() => {
  // Lot I : relue après une modification faite hors d'Arnod, sans brouillon (R3).
  if (editor.value?.reloaded && editor.value.saveState === "saved") {
    return "⟳ Rechargé depuis le disque";
  }
  // Lot K (4.2-c) : rien n'est écrit tant que le secret en clair attend un choix.
  const held = editor.value?.secretHold ? inputs.pendingSecrets(props.editorKey)[0] : null;
  if (held) return `Non enregistré : choisissez où va le ${held.label}`;
  switch (editor.value?.saveState) {
    case "pending":
      return "Modifications en attente…";
    case "saving":
      return "Enregistrement…";
    case "error":
      return "Non enregistré";
    default:
      return "✓ Enregistré";
  }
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
const added = computed(() => input.value?.added ?? []);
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
onBeforeUnmount(() => {
  clearTimeout(inspectTimer);
  inputs.forget(props.editorKey);
});

// --- Copier en cURL (5.1-b quater) -------------------------------------------------

const curlOpen = ref(false);
const curl = ref<CurlCopy | null>(null);
const curlError = ref<string | null>(null);
const curlBox = useTemplateRef<HTMLElement>("curlBox");
const curlButton = useTemplateRef<HTMLButtonElement>("curlButton");

/** Morceaux de la commande : les variables du shell (`$TOKEN`) sont mises en évidence. */
const curlParts = computed(() =>
  (curl.value?.command ?? "")
    .split(/(\$\{?[A-Z_][A-Z0-9_]*\}?)/)
    .map((text) => ({ text, variable: /^\$\{?[A-Z_]/.test(text) })),
);
const curlVariables = computed(() =>
  curlParts.value.filter((p) => p.variable).map((p) => p.text.replace(/[{}]/g, "")),
);

/** Place de la fenêtre cURL : posée sous `</>`, hors de la zone (qui coupe ce qui déborde). */
const curlPlace = ref<{ top: string; left: string }>({ top: "0", left: "0" });

function placeCurl(): void {
  const rect = curlButton.value?.getBoundingClientRect();
  if (!rect) return;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.min(30 * rem, window.innerWidth - 2 * rem);
  const left = Math.max(rem, Math.min(rect.left - 0.75 * rem, window.innerWidth - width - rem));
  curlPlace.value = { top: `${String(rect.bottom + 6)}px`, left: `${String(left)}px` };
}

async function openCurl(copy: boolean): Promise<void> {
  curlError.value = null;
  placeCurl();
  curlOpen.value = true;
  try {
    curl.value = await inputs.curl(props.editorKey);
  } catch (cause) {
    curl.value = null;
    curlError.value = cause instanceof Error ? cause.message : String(cause);
    return;
  }
  if (copy) await copyCurl();
  await nextTick();
  curlBox.value?.focus();
}

async function copyCurl(): Promise<void> {
  if (!curl.value) return;
  try {
    await navigator.clipboard.writeText(curl.value.command);
    toasts.show("✓ Requête copiée en cURL.");
  } catch {
    toasts.show("Copie impossible : sélectionnez la commande, puis Ctrl+C.");
  }
}

function closeCurl(): void {
  curlOpen.value = false;
  void nextTick(() => curlButton.value?.focus());
}

function onCurlFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null;
  if (next && (curlBox.value?.contains(next) || curlButton.value?.contains(next))) return;
  if (next) curlOpen.value = false;
}

/**
 * Raccourcis de l'éditeur, d'après les préférences du poste (1.6-f bis) : Ctrl+Maj+C copie la
 * requête en cURL, Ctrl+Entrée l'envoie (par défaut ; code de la touche, pour l'AZERTY).
 */
function onKeydown(event: KeyboardEvent): void {
  if (shortcuts.matches(event, "copyCurl")) {
    event.preventDefault();
    void openCurl(true);
  } else if (shortcuts.matches(event, "send")) {
    event.preventDefault();
    if (!editor.value?.sending) guard(() => workbench.send(props.editorKey));
  }
}

// --- Onglets (X1, X9) : un ensemble fixe par nature, puis « Plus ▾ » ----------------------

/** V3 lot A : requête GraphQL (4.5-a). */
const isGraphql = computed(() => request.value?.protocol === "graphql");
/** V3 lot C : connexion WebSocket (4.5-c). */
const isWebsocket = computed(() => request.value?.protocol === "websocket");
/** V5 lot A : requête SOAP (4.3-f), toujours en POST. */
const isSoap = computed(() => request.value?.protocol === "soap");
const protocol = computed(() => request.value?.protocol ?? "http");
const tabSet = computed(() => editorTabs(nature.value, linked.value, protocol.value));
/** L'onglet ouvert est gardé pour la requête (X9). */
const viewKey = computed(() => props.editorKey);
const tab = computed<EditorTab>({
  get: () => {
    const chosen = editorView.tabOf(viewKey.value);
    const all = [...tabSet.value.shown, ...tabSet.value.more];
    return chosen !== null && all.includes(chosen)
      ? chosen
      : defaultTab(request.value?.method ?? "GET", protocol.value);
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

// Le nombre de cas de « Données » se lit sans ouvrir l'onglet (compteur de « Plus ▾ »).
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
    case "team":
      return false;
    default:
      return (countOf(id) ?? 0) === 0;
  }
}

/** Onglets de la rangée : les fixes, puis l'onglet de « Plus ▾ » choisi (4.7-a). */
const rowTabs = computed<EditorTab[]>(() =>
  tabSet.value.more.includes(tab.value) ? [...tabSet.value.shown, tab.value] : tabSet.value.shown,
);
const moreItems = computed<MenuItem[]>(() =>
  tabSet.value.more.map((id) => {
    const count = countOf(id);
    return {
      id,
      label: TAB_LABELS[id],
      detail: count ? String(count) : undefined,
      tag: count === undefined && !isEmpty(id) && id !== "team" ? "rempli" : undefined,
    };
  }),
);
/** « Plus ▾ » porte le nombre de ses onglets qui ont du contenu (X1). */
const moreFilled = computed(() => tabSet.value.more.filter((id) => !isEmpty(id)).length);

function tabElementId(id: EditorTab): string {
  return `${uid}-tab-${id}`;
}

// Zone étroite : la rangée défile, l'onglet ouvert y reste visible.
watch(
  () => [tab.value, rowTabs.value.length] as const,
  async ([id]) => {
    await nextTick();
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

// --- Lot E : modifié depuis l'envoi (écart 4.2-b), curseur dans l'adresse (4.1-b) ---------

/**
 * « Remplacer par une assertion… » du rapport d'import (AM42) : l'onglet « Assertions » s'ouvre
 * sur une assertion ajoutée, sa cible prête à la saisie.
 */
watch(
  [() => sidebar.assertionFocus, request],
  async ([focus, draft]) => {
    if (focus !== props.editorKey || !draft) return;
    sidebar.consumeAssertionFocus(props.editorKey);
    tab.value = "assertions";
    draft.assertions = [...draft.assertions, manualAssertion()];
    await nextTick();
    const targets = editorRoot.value?.querySelectorAll<HTMLInputElement>(
      '.assertions input[aria-label^="Cible de l"]',
    );
    targets?.[targets.length - 1]?.focus();
  },
  { immediate: true },
);

const changedSinceSent = computed(() => workbench.isChangedSinceSent(props.editorKey));
/**
 * « Modifié depuis l'envoi · Revenir » prend la place de « ✓ Enregistré » dans la ligne de titre
 * (X1) ; un enregistrement en échec ou suspendu reste dit en premier.
 */
const showUnsent = computed(
  () =>
    changedSinceSent.value &&
    editor.value?.saveState !== "error" &&
    editor.value?.secretHold !== true &&
    editor.value?.reloaded !== true,
);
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
    :class="{ 'editor--narrow': narrow }"
    aria-label="Requête"
    @keydown="onKeydown"
  >
    <!-- Titre pour les lecteurs d'écran : les sections de l'éditeur (h3) ont un parent (DI5). -->
    <h2 class="visually-hidden">Requête {{ request.name }}</h2>
    <!-- Ligne de titre (X1) : ce qui précède, le nom, les étiquettes, puis à droite la pastille
         d'environnement (X8), l'état et le menu ⋯. -->
    <div class="editor__title">
      <StepBar
        v-if="nature === 'step' && editor"
        :project-id="editor.projectId"
        :path="editor.path"
        :compact="narrow"
      />
      <template v-else-if="contract">
        <button
          type="button"
          class="editor__prefix editor__contract"
          :title="`Ouvrir le contrat (${contract.file}) · ${contract.operation}`"
          @click="openContract"
        >
          {{ contract.name }}<span class="sr-only"> · {{ contract.operation }}</span>
        </button>
      </template>
      <span v-else-if="folderName" class="editor__prefix editor__folder" :title="folder">
        {{ folderName }}
      </span>
      <span
        v-if="nature !== 'step' && (contract || folderName)"
        class="editor__sep"
        aria-hidden="true"
        >›</span
      >
      <EditableTitle
        ref="title"
        class="editor__name"
        :name="request.name"
        label="Nom de la requête"
        @commit="renameTo"
      />
      <TagsEditor
        v-if="editor"
        v-model="request.tags"
        class="editor__tags"
        compact
        :project-id="editor.projectId"
        label="Étiquettes de la requête"
      />
      <span class="editor__spacer" />
      <TrialFiling v-if="inbox && request.contract" :editor-key="editorKey" />
      <slot name="actions" />
      <EnvironmentChip
        v-if="editor"
        :project-id="editor.projectId"
        variant="title"
        :reduced="narrow"
      />
      <!-- `data-save` : l'état d'enregistrement, aussi quand « Modifié depuis l'envoi » le cache. -->
      <div class="editor__state" role="status" :data-save="editor?.saveState ?? 'saved'">
        <p v-if="showUnsent" class="editor__unsent" :title="saveLabel">
          <span class="editor__dot" aria-hidden="true">●</span>
          <span>{{ narrow ? "Modifié" : "Modifié depuis l'envoi" }}</span>
          <span aria-hidden="true">·</span>
          <button type="button" class="link" @click="workbench.revertToSent(editorKey)">
            Revenir<span class="sr-only"> à la version envoyée</span>
          </button>
        </p>
        <p
          v-else
          class="editor__saved"
          :class="`editor__saved--${editor?.saveState ?? 'saved'}`"
          :title="editor?.saveError ?? (compactStatus ? saveLabel : undefined)"
        >
          <template v-if="compactStatus && saveLabel === '✓ Enregistré'">
            <span aria-hidden="true">✓</span>
            <span class="visually-hidden">Enregistré</span>
          </template>
          <template v-else>{{ saveLabel }}</template>
          <button
            v-if="editor?.saveState === 'error'"
            type="button"
            class="link"
            @click="retrySave"
          >
            Réessayer
          </button>
        </p>
      </div>
      <BaseMenu
        :items="menuItems"
        :label="`Actions de la requête ${request.name}`"
        align="end"
        @select="onMenu"
      >
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="editor__menu"
            :aria-label="`Actions de la requête ${request.name}`"
            :title="`Actions de la requête ${request.name}`"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
    </div>
    <!-- V8 lot C (6.6-b) : l'étape d'un test à revoir. -->
    <ReviewBanner
      v-if="isStep && editor && stepTest"
      :project-id="editor.projectId"
      :path="stepTest"
      class="editor__review"
    />
    <CoversField
      v-if="isStep && editor && stepTest"
      :project-id="editor.projectId"
      :test="stepTest"
      class="editor__covers"
    />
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
        <label v-if="!isGraphql && !isWebsocket && !isSoap" :for="ids.method" class="sr-only"
          >Méthode</label
        >
        <select
          v-if="!isGraphql && !isWebsocket && !isSoap"
          :id="ids.method"
          v-model="request.method"
          class="editor__method"
          :class="`editor__method--${request.method.toLowerCase()}`"
        >
          <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
        </select>
        <label :for="ids.url" class="sr-only">Adresse</label>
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
      <span class="editor__curl">
        <button
          ref="curlButton"
          type="button"
          class="editor__curl-button"
          aria-label="Copier la requête en cURL"
          title="Copier en cURL (Ctrl+Maj+C)"
          aria-haspopup="dialog"
          :aria-expanded="curlOpen"
          @click="curlOpen ? closeCurl() : openCurl(false)"
        >
          &lt;/&gt;
        </button>
        <div
          v-if="curlOpen"
          ref="curlBox"
          class="curl"
          :style="curlPlace"
          role="dialog"
          aria-label="Copier la requête en cURL"
          tabindex="-1"
          @keydown.escape.stop.prevent="closeCurl"
          @focusout="onCurlFocusOut"
        >
          <div class="curl__head">
            <span class="curl__title">Copier la requête <span class="curl__tag">cURL</span></span>
            <span v-if="curl" class="curl__env">variables de {{ curl.environment }}</span>
          </div>
          <p v-if="curlError" class="curl__error" role="alert">{{ curlError }}</p>
          <pre
            v-else
            class="curl__command"
          ><template v-for="(part, i) in curlParts" :key="i"><b v-if="part.variable" class="curl__variable">{{ part.text }}</b><template v-else>{{ part.text }}</template></template></pre>
          <div class="curl__foot">
            <p class="curl__note">
              <template v-if="curlVariables.length === 1 && curlVariables[0] === '$TOKEN'">
                Le jeton est remplacé par $TOKEN : aucun secret ne quitte Arnod.
              </template>
              <template v-else-if="curlVariables.length > 0">
                Secrets remplacés par {{ curlVariables.join(", ") }} : aucun secret ne quitte Arnod.
              </template>
              <template v-else>Variables résolues, aucun secret dans la commande.</template>
            </p>
            <BaseButton :disabled="curl === null" @click="copyCurl">Copier</BaseButton>
          </div>
        </div>
      </span>
      <BaseButton v-if="editor?.sending" @click="guard(() => workbench.cancelSend(editorKey))">
        Annuler
      </BaseButton>
      <!-- X8 (3.3-c) : vers un environnement protégé, le cadenas et son nom ; la confirmation
           reste demandée à chaque envoi. -->
      <BaseButton
        v-else
        variant="primary"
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
        <svg v-else-if="!isWebsocket" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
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
    <!-- 5.1-b ter (S9) : valeur et portée d'une variable inconnue saisies sur place. -->
    <UnknownVariables
      v-if="unknown.length > 0 && editor"
      :id="ids.unknown"
      :project-id="editor.projectId"
      :environment="input?.environment ?? ''"
      :variables="unknown"
    />

    <!-- X1 : un ensemble fixe par nature, puis « Plus ▾ » ; l'onglet de « Plus » choisi rejoint
         la rangée. Un onglet vide est estompé. -->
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
      <BaseMenu
        :items="moreItems"
        label="Autres sections de la requête"
        align="end"
        @select="choose"
      >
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
          >
            Plus
            <span v-if="moreFilled > 0" class="editor__badge" aria-hidden="true">{{
              moreFilled
            }}</span>
            <span class="editor__caret" aria-hidden="true">▾</span>
          </button>
        </template>
      </BaseMenu>
    </div>

    <div :id="ids.panel" role="tabpanel" :aria-labelledby="tabElementId(tab)" class="editor__panel">
      <div v-if="tab === 'params'" class="stack">
        <PairsEditor
          v-model="request.params"
          kind="query"
          label="Paramètres de requête"
          title="Paramètres de requête"
          text-format="query"
          add-label="+ Paramètre"
          value-title="Valeur d'exemple"
        />
        <!-- X3 : seulement si l'adresse en contient. -->
        <template v-if="pathNames.length > 0">
          <h3 class="section">Paramètres de chemin</h3>
          <div v-for="name in pathNames" :key="name" class="path-param">
            <span class="path-param__name"><span aria-hidden="true">{ }</span> {{ name }}</span>
            <input
              v-variables="known"
              class="path-param__input"
              type="text"
              spellcheck="false"
              :value="pathParam(name)?.value ?? ''"
              :aria-label="`Valeur de ${name}`"
              placeholder="Valeur d'exemple"
              @input="setPathParam(name, 'value', ($event.target as HTMLInputElement).value)"
            />
            <input
              class="path-param__input path-param__description"
              type="text"
              :value="pathParam(name)?.description ?? ''"
              :aria-label="`Description de ${name}`"
              placeholder="Description"
              @input="setPathParam(name, 'description', ($event.target as HTMLInputElement).value)"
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
        v-model:extractions="request.extractions"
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
          title="De cette requête"
          text-format="header"
          add-label="+ En-tête"
        />
        <template v-if="request.inherited.headers.length > 0">
          <h3 class="caption">Hérités · {{ request.inherited.headers.length }}</h3>
          <ul class="sent">
            <li v-for="h in request.inherited.headers" :key="h.name" class="sent__row">
              <code class="sent__name">{{ h.name }}</code>
              <code class="sent__value">{{ h.value }}</code>
              <span class="sent__source">{{ h.source }}</span>
            </li>
          </ul>
        </template>
        <template v-if="added.length > 0">
          <h3 class="caption">
            Ajoutés à l'envoi · {{ added.length }} <span class="caption__by">par Arnod</span>
          </h3>
          <ul class="sent sent--added" aria-label="En-têtes ajoutés par Arnod à l'envoi">
            <li v-for="h in added" :key="h.name" class="sent__row">
              <code class="sent__name">{{ h.name }}</code>
              <code class="sent__value">{{ h.value }}</code>
              <span v-if="h.origin !== 'client'" class="sent__source">
                {{ h.origin === "auth" ? (h.source ?? "Auth") : "Corps" }}
              </span>
            </li>
          </ul>
          <p class="hint">
            Un en-tête du même nom saisi plus haut remplace celui d'Arnod, sauf celui de l'onglet
            Auth. « Envoyé » montre les valeurs réellement parties.
          </p>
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

      <div v-else-if="tab === 'docs'" class="stack">
        <label class="section" :for="ids.docs">Documentation, en Markdown</label>
        <textarea :id="ids.docs" v-model="request.docs" class="editor__docs" />
      </div>

      <SettingsEditor
        v-else-if="tab === 'settings'"
        v-model="request.settings"
        :inherited="request.inherited.settings"
      />

      <VariablesEditor
        v-else-if="tab === 'variables' && editor"
        v-model="request.extractions"
        :project-id="editor.projectId"
        :path="editor.path"
        :extracted="editor.outcome?.sent?.extracted ?? null"
      />

      <TeamHistory
        v-else-if="tab === 'team' && editor"
        :project-id="editor.projectId"
        :path="editor.path"
      />

      <DataEditor v-else-if="tab === 'data'" :editor-key="editorKey" />

      <AssertionsEditor
        v-else
        v-model="request.assertions"
        :linked="request.contract !== undefined"
        :results="editor?.outcome?.assertions ?? null"
      />
    </div>

    <TemplateTransferDialog
      v-if="templating"
      open
      :editor-key="editorKey"
      @close="templating = false"
    />
    <p v-if="request.preserved.length > 0" class="editor__preserved" role="note">
      Conservé dans le fichier sans être modifié par Arnod : {{ request.preserved.join(", ") }}.
    </p>
    <DynamicValuesMenu
      :root="editorRoot"
      :variables="input?.variables ?? []"
      :step="nature === 'step'"
    />
  </section>
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

/*
 * Ligne de titre (X1) : ce qui précède le nom, le nom, les étiquettes, puis à droite la pastille,
 * l'état et ⋯. Une seule rangée : le nom et les étiquettes se coupent les premiers.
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

.editor__contract {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-body);
  background: none;
  cursor: pointer;
}

.editor__contract:hover {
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

.editor__saved,
.editor__unsent {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  white-space: nowrap;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.editor__saved--error {
  color: var(--color-danger);
}

.editor__unsent {
  color: var(--color-link);
}

.editor__dot {
  font-size: var(--text-caption);
}

.editor__menu {
  display: inline-grid;
  flex: none;
  place-items: center;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.editor__menu:hover,
.editor__menu[aria-expanded="true"] {
  color: var(--color-text);
  background-color: var(--color-chip);
}

/* « Couvre » d'une étape : les exigences de son test (6.2-c). */
.editor__covers,
.editor__review {
  margin: -0.5rem 0 0;
}

/* La description, sous le titre quand elle existe : un clic la modifie. */
.editor__about {
  margin: -0.5rem 0 0;
}

.editor__description {
  box-sizing: border-box;
  width: 100%;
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

/*
 * La barre d'adresse est le champ principal, plus haute que les autres contrôles : la méthode et
 * l'adresse y forment un seul champ (4.2-b bis).
 */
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
  min-height: calc(var(--control-lg) - 2px);
  border: 0;
  font: inherit;
  color: var(--color-text);
}

.editor__method {
  flex: none;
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
  padding: 0.3125rem 0.625rem;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  font-family: var(--font-mono);
  font-size: var(--text-body-large);
  background-color: var(--color-surface);
}

/* `</>` : copier en cURL, et sa fenêtre posée sous le bouton. */
.editor__curl {
  position: relative;
  display: flex;
}

.editor__curl-button {
  box-sizing: border-box;
  width: var(--control-lg);
  min-height: var(--control-lg);
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: 600 var(--text-body) var(--font-mono);
  color: var(--color-link);
  background-color: var(--color-surface);
  cursor: pointer;
}

.editor__curl-button:hover,
.editor__curl-button[aria-expanded="true"] {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.curl {
  position: fixed;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: min(30rem, calc(100vw - 2rem));
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-popover);
}

.curl:focus {
  outline: none;
}

.curl__head,
.curl__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.625rem 0.875rem;
}

.curl__head {
  border-bottom: 1px solid var(--color-border);
}

.curl__foot {
  flex-wrap: nowrap;
  border-top: 1px solid var(--color-border);
}

.curl__title {
  font-size: var(--text-body);
  font-weight: 600;
}

.curl__tag {
  margin-left: 0.25rem;
  padding: 0.0625rem 0.375rem;
  border-radius: var(--radius-pill);
  font: 600 var(--text-small) var(--font-mono);
  background-color: var(--color-chip);
}

.curl__env,
.curl__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.curl__command {
  margin: 0;
  padding: 0.75rem 0.875rem;
  max-height: 16rem;
  overflow: auto;
  font: var(--text-body) / 1.6 var(--font-mono);
  white-space: pre;
  user-select: text;
}

.curl__variable {
  font-weight: 600;
  color: var(--color-link);
}

.curl__error {
  margin: 0;
  padding: 0.75rem 0.875rem;
  font-size: var(--text-body);
  color: var(--color-danger);
}

/* Les onglets et « Plus ▾ » sur une rangée ; zone étroite : la rangée défile. */
.editor__tabbar {
  display: flex;
  align-items: stretch;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.editor__tabs {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.editor__tabs::-webkit-scrollbar {
  display: none;
}

.editor__tab {
  flex: none;
  padding: 0.4375rem 0.375rem;
  white-space: nowrap;
  border: 0;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  border-bottom: 2px solid transparent;
  background: none;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-muted);
  cursor: pointer;
}

.editor__tab:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.editor__tab[aria-selected="true"] {
  border-bottom-color: var(--color-focus);
  background-color: var(--color-accent-soft);
  font-weight: 600;
  color: var(--color-text);
}

/* Un onglet vide est estompé par sa couleur, jamais retiré (X1). */
.editor__tab--empty {
  color: var(--color-subtle);
}

.editor__more {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 0.25rem;
  padding: 0.4375rem 0.375rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  font-size: var(--text-body);
  white-space: nowrap;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.editor__more:hover,
.editor__more[aria-expanded="true"] {
  color: var(--color-text);
}

.editor__caret {
  font-size: 0.625rem; /* impeccable-disable-line design-system-font-size: glyphe ▾ du menu (exception R1 à R8) */
}

.editor__lock {
  margin-right: -0.125rem;
}

.editor__badge {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  background: var(--color-chip);
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.section {
  margin: 0.25rem 0 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.hint {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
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
  margin: 0.5rem 0 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.caption__by {
  margin-left: 0.25rem;
  font-weight: 400;
}

.sent {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-body);
}

.sent__row {
  display: grid;
  grid-template-columns: minmax(7rem, 2fr) minmax(0, 3fr) auto;
  gap: 0.5rem;
  align-items: baseline;
  padding: 0.375rem 0 0.375rem 1.5rem;
  border-bottom: 1px solid var(--color-border);
}

.sent__name,
.sent__value {
  min-width: 0;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
}

.sent--added .sent__name,
.sent--added .sent__value {
  color: var(--color-muted);
}

.sent__source {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.editor__docs {
  min-height: 12rem;
  font: var(--text-body) var(--font-mono);
  resize: vertical;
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
  .editor__contract,
  .editor__curl-button,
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

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
