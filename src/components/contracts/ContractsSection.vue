<script setup lang="ts">
/**
 * Contrats d'un projet, en tête de la barre latérale (C1 à C4, C11), et leurs requêtes
 * (docs/plan-requetes-dans-contrats.md, RC1 à RC5) : un contrat se déplie en ressources, une
 * ressource en opérations « MÉTHODE /chemin », une opération en requêtes liées ; « Hors contrat »
 * regroupe celles dont l'opération manque (R4). Un clic sur une opération ouvre son endpoint, ou
 * crée sa requête ; la requête de l'onglet actif est révélée (RC4) et, repliée, mise en évidence
 * sur sa ligne visible la plus proche (RC2). Le « + » de la section ouvre la fenêtre d'ajout
 * (étude des parcours, S1) : coller un contrat ou son adresse, choisir un fichier ou créer un
 * contrat vide. Les lignes suivent la grille de la barre latérale (B5) ; `add` est exposé au menu
 * « + » du projet.
 *
 * Lot D (docs/plan-mvp-d-barre-laterale.md) : la section se replie, vide elle l'est par défaut
 * (D1, R6). La ligne d'une opération est son endpoint (Q4) : le nombre de ses réponses attendues,
 * son statut et son menu ⋯ ; dépliée, elle liste ses réponses attendues par code, puis les autres
 * requêtes de l'opération (E1 à E3).
 */
import { openContextMenu } from "@/lib/contextMenu";
import { computed, onMounted, ref, watch } from "vue";

import { useAddToTest } from "@/composables/useAddToTest";
import { useContractAdd } from "@/composables/useContractAdd";
import { vSpring } from "@/composables/useSpringOpen";
import ContractDialog from "@/components/contracts/ContractDialog.vue";
import LinkedRequestRow from "@/components/contracts/LinkedRequestRow.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import SectionHeading from "@/components/ui/SectionHeading.vue";
import type { MenuItem } from "@/components/ui/menu";
import NameDialog from "@/components/workbench/NameDialog.vue";
import StatusCount from "@/components/workbench/StatusCount.vue";
import StatusMark from "@/components/workbench/StatusMark.vue";
import TrialFilingDialog from "@/components/workbench/TrialFilingDialog.vue";
import { countLabel } from "@/lib/format";
import { countStatuses } from "@/lib/status";
import { requestShown } from "@/lib/tabs";
import { vTitleIfCut } from "@/lib/truncate";
import { useCatalogStore } from "@/stores/catalog";
import { type ContractNode, useContractsStore } from "@/stores/contracts";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { type TransferSource, useTransferStore } from "@/stores/transfer";
import {
  REQUEST_DRAG,
  currentDrag,
  dragged,
  dropMode,
  startOperationDrag,
  startRequestDrag,
  type DraggedOperation,
} from "@/lib/requestDrag";
import { useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type {
  ContractSummary,
  ExampleRef,
  LinkedView,
  OperationNode,
  RequestStatus,
  ResourceView,
} from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const contracts = useContractsStore();
const windows = useWindowsStore();
const workbench = useWorkbenchStore();
const transfer = useTransferStore();

/** Dernière exécution de l'endpoint d'une opération, sa première requête (ST1, Q4 du lot D). */
function endpointStatus(operation: OperationNode): RequestStatus | null {
  const endpoint = operation.requests[0];
  return endpoint ? (workbench.statuses[props.projectId]?.[endpoint.path] ?? null) : null;
}

/** Réponses attendues de l'endpoint (E1). */
function examplesOf(operation: OperationNode): ExampleRef[] {
  return operation.requests[0]?.examples ?? [];
}

/** L'opération se déplie : réponses attendues de l'endpoint, ou autres requêtes (E2). */
function expandable(operation: OperationNode): boolean {
  return examplesOf(operation).length > 0 || operation.requests.length > 1;
}

/** Famille d'un code, pour sa couleur (comme `ExpectedResponses`). */
function family(status: number | null): string {
  return status === null ? "none" : `${String(Math.floor(status / 100))}xx`;
}

/** Texte visible d'une réponse attendue : son code (« — » sans code) et son nom. */
function exampleLabel(example: ExampleRef): string {
  return `${example.status === null ? "—" : String(example.status)} ${example.name || "Sans nom"}`;
}

/** Réponse ouverte depuis la barre latérale, sur l'endpoint de l'onglet actif (E3). */
function exampleShown(operation: OperationNode, example: ExampleRef): boolean {
  const endpoint = operation.requests[0];
  const shown = sidebar.shownExample;
  return (
    endpoint !== undefined &&
    endpoint.path === activeRequest.value &&
    shown?.key === requestKey(props.projectId, endpoint.path) &&
    shown.index === example.index
  );
}

/** Ouvre l'endpoint sur ses réponses attendues, la réponse choisie (E3). */
async function openExample(operation: OperationNode, example: ExampleRef): Promise<void> {
  const endpoint = operation.requests[0];
  if (endpoint) await sidebar.openExample(props.projectId, endpoint.path, example.index);
}
const toasts = useToastStore();
const catalog = useCatalogStore();
const projectName = computed(() => catalog.projectById(props.projectId)?.name ?? "");
const list = computed(() => contracts.lists[props.projectId] ?? []);

const sidebar = useSidebarStore();
const adding = useContractAdd(() => props.projectId);
const { mode, text, error, busy } = adding;
/** Requête liée en cours de renommage (RC5). */
const renaming = ref<LinkedView | null>(null);
const renameError = ref<string | null>(null);

/** Section dépliée : vide, repliée par défaut (D1, R6). */
const open = computed(() =>
  sidebar.isSectionOpen(props.projectId, "contracts", list.value.length === 0),
);

function toggleSection(): void {
  sidebar.setSectionOpen(props.projectId, "contracts", !open.value);
}

onMounted(() => {
  if (!(props.projectId in contracts.lists)) {
    contracts.loadList(props.projectId).catch((caught: unknown) => {
      toasts.showError(caught);
    });
  }
});

// --- Dépliage et sélection --------------------------------------------------

function contractNode(contract: ContractSummary): ContractNode {
  return { kind: "contract", path: contract.path };
}

function resourceNode(contract: ContractSummary, resource: ResourceView): ContractNode {
  return { kind: "resource", path: contract.path, resource: resource.path };
}

function operationNode(contract: ContractSummary, operation: OperationNode): ContractNode {
  return { kind: "operation", path: contract.path, operation: operation.key };
}

function unplacedNode(contract: ContractSummary): ContractNode {
  return { kind: "unplaced", path: contract.path };
}

/** Chevron de 12 px de la maquette 1.2-h : ouvert vers le bas, fermé vers la droite. */
function chevron(open: boolean): string {
  return open ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5";
}

function isOpen(node: ContractNode): boolean {
  return contracts.isExpanded(props.projectId, node);
}

function toggle(node: ContractNode): void {
  contracts.toggleExpanded(props.projectId, node);
}

/** Replié, il se déplie quand on s'y arrête en glissant une requête vers une opération. */
function unfold(node: ContractNode): (() => void) | null {
  return isOpen(node)
    ? null
    : () => {
        toggle(node);
      };
}

/** Requête de ce projet affichée dans l'onglet actif de la fenêtre. */
const activeRequest = computed(() => {
  const content = windows.activeTab?.content;
  return content?.kind === "request" && content.projectId === props.projectId ? content.path : null;
});

/** Celle que montre l'onglet actif : la requête active, ou l'endpoint de la page d'un contrat. */
const shownRequest = computed(() => requestShown(windows.activeTab, props.projectId));

function holds(requests: LinkedView[]): boolean {
  return activeRequest.value !== null && requests.some((r) => r.path === activeRequest.value);
}

function operationHolds(operation: OperationNode): boolean {
  return holds(operation.requests);
}

/**
 * Ligne de l'opération mise en évidence : l'onglet actif montre son endpoint (la ligne est
 * l'endpoint, Q4 du lot D), ou elle est repliée sur la requête active (RC2).
 */
function operationSelected(contract: ContractSummary, operation: OperationNode): boolean {
  const endpoint = operation.requests[0];
  if (endpoint !== undefined && endpoint.path === shownRequest.value) return true;
  return !isOpen(operationNode(contract, operation)) && operationHolds(operation);
}

function resourceHolds(resource: ResourceView): boolean {
  return resource.operations.some(operationHolds);
}

function contractHolds(contract: ContractSummary): boolean {
  return holds(contract.unplaced) || contract.resources.some(resourceHolds);
}

/** La ligne de cette requête liée est affichée : rien ne la replie. */
function rowShown(contract: ContractSummary, request: string | null): boolean {
  if (request === null || !isOpen(contractNode(contract))) return false;
  const isShown = (r: LinkedView): boolean => r.path === request;
  if (contract.unplaced.some(isShown)) return isOpen(unplacedNode(contract));
  return contract.resources.some(
    (resource) =>
      isOpen(resourceNode(contract, resource)) &&
      resource.operations.some((operation) => {
        const place = operation.requests.findIndex(isShown);
        return place === 0 || (place > 0 && isOpen(operationNode(contract, operation)));
      }),
  );
}

/**
 * Page du contrat active, tant que la ligne de l'endpoint qu'elle montre n'est pas affichée
 * (docs/plan-contrat-une-page.md, CO7) ; ou contrat replié sur la requête active (RC2).
 */
function contractSelected(contract: ContractSummary): boolean {
  const content = windows.activeTab?.content;
  if (content?.kind === "contract" && content.projectId === props.projectId)
    return content.path === contract.path && !rowShown(contract, shownRequest.value);
  return !isOpen(contractNode(contract)) && contractHolds(contract);
}

// Requête active ouverte ailleurs (page du contrat, autre fenêtre, essai) : son contrat se
// déplie, une fois la liste à jour si elle ne l'est pas encore (RC4).
let pendingReveal: string | null = null;

function tryReveal(): void {
  if (pendingReveal !== null && contracts.reveal(props.projectId, pendingReveal)) {
    pendingReveal = null;
    if (!open.value) sidebar.setSectionOpen(props.projectId, "contracts", true);
  }
}

watch(
  activeRequest,
  (path) => {
    pendingReveal = path;
    tryReveal();
  },
  { immediate: true },
);
watch(list, tryReveal);

// --- Actions -----------------------------------------------------------------

defineExpose({ add: onAdd });

function onAdd(id: string): void {
  if (!open.value) sidebar.setSectionOpen(props.projectId, "contracts", true);
  adding.choose(id);
}

function itemsFor(contract: ContractSummary): MenuItem[] {
  return [
    { id: "open", label: "Ouvrir" },
    { id: "run", label: "Exécuter le contrat", disabled: contract.error !== null },
    // Essais de « Non classés » (2.2-d) : rangés avec leur contrat déduit.
    ...(catalog.isInbox(props.projectId) && contract.deduced && contract.error === null
      ? [{ id: "file", label: "Ranger dans un projet…" }]
      : []),
    { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
  ];
}

/** Contrat déduit dont les essais sont à ranger dans un projet (2.2-d). */
const filing = ref<ContractSummary | null>(null);

/** Le contrat a des requêtes à exécuter : sa ligne porte ▶ (X7, S4). */
function runnable(contract: ContractSummary): boolean {
  return (
    contract.error === null &&
    contract.resources.some((r) => r.operations.some((o) => o.requests.length > 0))
  );
}

/** ▶ de la ligne d'un contrat : son nom dit l'environnement du run (X8). */
function runLabel(contract: ContractSummary): string {
  const environment = workbench.activeEnvironment(props.projectId);
  const what = `Exécuter le contrat ${contract.name}`;
  return environment ? `${what} sur ${environment}` : what;
}

async function onItem(id: string, contract: ContractSummary): Promise<void> {
  try {
    if (id === "open") await contracts.show(props.projectId, contract.path);
    else if (id === "run") await contracts.runContract(props.projectId, contract.path);
    else if (id === "file") filing.value = contract;
    else if (id === "delete") await contracts.remove(props.projectId, contract.path, contract.name);
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Une requête peut être créée pour l'opération (méthode envoyable, contrat lisible). */
function creatable(contract: ContractSummary, operation: OperationNode): boolean {
  return operation.supported && contract.error === null;
}

/**
 * Ouvre l'endpoint de l'opération (RC2), en aperçu sur un simple clic (lot F, 1.3-a), ou crée
 * sa requête (RC3).
 */
async function onOperation(
  contract: ContractSummary,
  operation: OperationNode,
  preview = true,
): Promise<void> {
  const endpoint = operation.requests[0];
  if (endpoint) await workbench.openRequest(props.projectId, endpoint.path, preview);
  else if (preview && creatable(contract, operation)) {
    await contracts.createForOperation(props.projectId, contract.path, operation.key);
  }
}

/**
 * Nom accessible de la ligne d'une opération (AC9) : son texte visible d'abord (« GET /orders »),
 * puis ce que montrent ses marques (réponses attendues, dernier résultat) ou « créer la requête ».
 */
function operationLabel(contract: ContractSummary, operation: OperationNode): string {
  const parts = [`${operation.method} ${operation.path}`];
  if (operation.requests.length === 0) {
    if (creatable(contract, operation)) parts.push("créer la requête");
    return parts.join(", ");
  }
  const examples = examplesOf(operation).length;
  if (examples > 0) parts.push(countLabel(examples, "réponse attendue", "réponses attendues"));
  const status = endpointStatus(operation);
  if (status) parts.push(status.passed ? "réussie" : "en échec");
  return parts.join(", ");
}

/** « Ajouter à un test ▸ », première entrée de chaque ligne (docs/plan-creer-en-glissant.md, R8). */
const { entry: addToTest, select: selectTest } = useAddToTest(() => props.projectId);

/** Actions de l'endpoint, sur la ligne de son opération (RC5, Q4 du lot D). */
const endpointItems = computed<MenuItem[]>(() => [
  ...(addToTest.value ? [addToTest.value] : []),
  { id: "rename", label: "Renommer", separatorBefore: addToTest.value !== null },
  { id: "duplicate", label: "Dupliquer" },
  // Lot J (4.1-g).
  { id: "copy-move", label: "Copier ou déplacer…" },
  { id: "delete", label: "Supprimer", tone: "danger", separatorBefore: true },
]);

/** Actions d'une opération qui n'a pas encore de requête (CG5). */
const operationItems = computed<MenuItem[]>(() => [
  ...(addToTest.value ? [addToTest.value] : []),
  { id: "create", label: "Créer la requête", separatorBefore: addToTest.value !== null },
]);

/** Nom de l'opération : son résumé, sinon « POST /orders ». */
function operationName(operation: OperationNode): string {
  return operation.summary ?? `${operation.method} ${operation.path}`;
}

/** Opération sans requête, glissée ou ajoutée à un test : sa requête est créée d'abord (CG5). */
function draggedOperation(contract: ContractSummary, operation: OperationNode): DraggedOperation {
  return {
    projectId: props.projectId,
    contract: contract.path,
    operation: operation.key,
    name: operationName(operation),
  };
}

function menuLabel(operation: OperationNode): string {
  return `Actions pour ${operation.requests[0]?.name ?? operationName(operation)}`;
}

async function onOperationMenu(
  id: string,
  contract: ContractSummary,
  operation: OperationNode,
): Promise<void> {
  const endpoint = operation.requests[0];
  if (endpoint) await onRequest(id, endpoint);
  else if (!selectTest(id, { ...draggedOperation(contract, operation), kind: "operation" }))
    await onOperation(contract, operation);
}

/** Actions d'une requête liée (RC5) : l'ajouter à un test, puis celles de l'arborescence. */
async function onRequest(id: string, request: LinkedView): Promise<void> {
  const { projectId } = props;
  const { path, name } = request;
  if (selectTest(id, { kind: "request", projectId, path, name, mode: "copy" })) return;
  try {
    if (id === "rename") {
      renameError.value = null;
      renaming.value = request;
    } else if (id === "duplicate") await workbench.duplicate(props.projectId, request.path);
    else if (id === "copy-move")
      transfer.openDialog({ projectId: props.projectId, path: request.path, name: request.name });
    else if (id === "delete") await workbench.remove(props.projectId, request.path, request.name);
  } catch (caught) {
    toasts.showError(caught);
  }
}

// --- Lot J : copier, couper, coller et glisser sur une opération -----------------

/** Ctrl+C, Ctrl+X (l'endpoint), Ctrl+V (vers l'opération), Ctrl+Z sur la ligne. */
function onOperationKeydown(
  event: KeyboardEvent,
  contract: ContractSummary,
  operation: OperationNode,
): void {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
  const endpoint = operation.requests[0];
  if ((event.code === "KeyC" || event.code === "KeyX") && endpoint) {
    transfer.copy(
      { projectId: props.projectId, path: endpoint.path, name: endpoint.name },
      event.code === "KeyC" ? "copy" : "move",
    );
  } else if (event.code === "KeyV" && transfer.clipboard) {
    void bringTo(contract, operation, transfer.clipboard, transfer.clipboard.mode);
  } else if (event.code === "KeyZ" && transfer.last) {
    void transfer.undo().catch(toasts.showError);
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

/** Copie ou déplace la requête `source` sous l'opération, dont elle prend le lien. */
async function bringTo(
  contract: ContractSummary,
  operation: OperationNode,
  source: TransferSource,
  mode: "copy" | "move",
): Promise<void> {
  try {
    await transfer.apply(
      source,
      props.projectId,
      { kind: "operation", contract: contract.path, operation: operation.key },
      mode,
    );
  } catch (caught) {
    toasts.showError(caught);
  }
}

/** Glisser l'endpoint, ou l'opération qui n'en a pas encore (CG5) : l'étape en est une copie. */
function onOperationDragStart(
  event: DragEvent,
  contract: ContractSummary,
  operation: OperationNode,
): void {
  const { projectId } = props;
  const endpoint = operation.requests[0];
  if (endpoint)
    startRequestDrag(event, { projectId, path: endpoint.path, name: endpoint.name }, true);
  else startOperationDrag(event, draggedOperation(contract, operation));
}

const dropOn = ref<string | null>(null);

/** Une requête de cette opération y est déjà : la déposer ici ne changerait rien (R7). */
function staysOn(event: DragEvent, operation: OperationNode): boolean {
  const source = currentDrag();
  return (
    source?.projectId === props.projectId &&
    dropMode(event) === "move" &&
    operation.requests.some((r) => r.path === source.path)
  );
}

function onOperationDragOver(
  event: DragEvent,
  contract: ContractSummary,
  operation: OperationNode,
): void {
  if (!event.dataTransfer?.types.includes(REQUEST_DRAG) || staysOn(event, operation)) {
    dropOn.value = null;
    return;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = dropMode(event);
  dropOn.value = `${contract.path}#${operation.key}`;
}

async function onOperationDrop(
  event: DragEvent,
  contract: ContractSummary,
  operation: OperationNode,
): Promise<void> {
  dropOn.value = null;
  const source = dragged(event);
  if (!source || staysOn(event, operation)) return;
  event.preventDefault();
  await bringTo(contract, operation, source, dropMode(event));
}

async function rename(name: string): Promise<void> {
  const request = renaming.value;
  if (request === null) return;
  try {
    await workbench.rename(props.projectId, request.path, name);
    renaming.value = null;
  } catch (caught) {
    renameError.value = caught instanceof Error ? caught.message : String(caught);
  }
}
</script>

<template>
  <section
    class="contracts"
    :class="{ 'band--open': open }"
    :aria-label="`Contrats de ${projectName}`"
  >
    <SectionHeading
      icon="contracts"
      title="Contrats de service"
      :count="list.length"
      :expanded="open"
      @toggle="toggleSection"
    >
      <button
        type="button"
        class="contracts__tool"
        aria-haspopup="dialog"
        :aria-label="`Ajouter un contrat à ${projectName}`"
        :title="`Ajouter un contrat à ${projectName}`"
        @click="onAdd('text')"
      >
        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 2.5v7M2.5 6h7" />
        </svg>
      </button>
    </SectionHeading>
    <!-- 1.2-h : le contenu de la bande, rattaché à l'icône de la section par un trait. -->
    <div v-if="open" class="contracts__body">
      <ul v-if="list.length > 0" class="contracts__list">
        <li v-for="contract in list" :key="contract.path" class="contracts__item">
          <div
            v-spring="unfold(contractNode(contract))"
            class="contract-row"
            :class="{ 'contract-row--selected': contractSelected(contract) }"
            style="--depth: 2"
            data-context-row
            @contextmenu="openContextMenu"
          >
            <button
              type="button"
              class="contract-row__chevron"
              :aria-expanded="isOpen(contractNode(contract))"
              :aria-label="`${isOpen(contractNode(contract)) ? 'Replier' : 'Déplier'} le contrat ${contract.name}`"
              @click="toggle(contractNode(contract))"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path :d="chevron(isOpen(contractNode(contract)))" />
              </svg>
            </button>
            <button
              type="button"
              class="contract-row__main"
              :aria-current="contractSelected(contract) ? 'page' : undefined"
              :title="contract.error ?? `${contract.operationCount} opération(s)`"
              @click="contracts.show(projectId, contract.path, true)"
              @dblclick="contracts.show(projectId, contract.path)"
            >
              <span v-title-if-cut class="contract-row__name">{{ contract.name }}</span>
              <!-- 1.2-h : la version en texte estompé au bord droit, ni « API » ni pastille. -->
              <span v-if="contract.version && !contract.deduced" class="contract-row__version">{{
                contract.version
              }}</span>
              <span v-if="contract.error" class="contract-row__invalid" aria-label="illisible"
                >⚠</span
              >
            </button>
            <!-- X7, S4 : ▶ sur la ligne du contrat, au survol, au focus et sur la ligne active. -->
            <button
              v-if="runnable(contract)"
              type="button"
              class="contract-row__run"
              :aria-label="runLabel(contract)"
              :title="runLabel(contract)"
              @click="contracts.runContract(projectId, contract.path)"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M4 2.8v6.4L9.2 6z" />
              </svg>
            </button>
            <BaseMenu
              :items="itemsFor(contract)"
              :label="`Actions pour le contrat ${contract.name}`"
              align="end"
              @select="(id) => onItem(id, contract)"
            >
              <template #trigger="{ attrs }">
                <button
                  type="button"
                  class="contract-row__more"
                  v-bind="attrs"
                  data-context-menu
                  :aria-label="`Actions pour le contrat ${contract.name}`"
                >
                  ⋯
                </button>
              </template>
            </BaseMenu>
          </div>
          <ul
            v-if="isOpen(contractNode(contract))"
            class="contracts__group contracts__group--traced"
            style="--depth: 2"
            :aria-label="`Ressources du contrat ${contract.name}`"
          >
            <li v-for="resource in contract.resources" :key="resource.path">
              <div
                v-spring="unfold(resourceNode(contract, resource))"
                class="crow"
                :class="{
                  'crow--selected':
                    !isOpen(resourceNode(contract, resource)) && resourceHolds(resource),
                }"
                style="--depth: 3"
              >
                <button
                  type="button"
                  class="crow__main crow__resource"
                  :aria-expanded="isOpen(resourceNode(contract, resource))"
                  @click="toggle(resourceNode(contract, resource))"
                >
                  <span class="crow__lead" aria-hidden="true">
                    <svg class="crow__chevron" width="12" height="12" viewBox="0 0 12 12">
                      <path :d="chevron(isOpen(resourceNode(contract, resource)))" />
                    </svg>
                  </span>
                  <span class="crow__name">{{ resource.path }}</span>
                  <StatusCount
                    class="crow__count"
                    :count="
                      countStatuses(
                        resource.operations.flatMap((o) => o.requests.map((r) => r.path)),
                        workbench.statuses[projectId],
                      )
                    "
                    :fallback="resource.operations.length"
                  />
                </button>
              </div>
              <ul
                v-if="isOpen(resourceNode(contract, resource))"
                class="contracts__group contracts__group--traced"
                style="--depth: 3"
              >
                <li v-for="operation in resource.operations" :key="operation.key">
                  <div
                    class="crow crow--operation"
                    data-context-row
                    :class="{
                      'crow--selected': operationSelected(contract, operation),
                      'crow--drop': dropOn === `${contract.path}#${operation.key}`,
                    }"
                    style="--depth: 4"
                    @contextmenu="openContextMenu"
                    @dragover="onOperationDragOver($event, contract, operation)"
                    @dragleave="dropOn = null"
                    @drop="onOperationDrop($event, contract, operation)"
                  >
                    <button
                      v-if="expandable(operation)"
                      type="button"
                      class="crow__toggle"
                      :aria-expanded="isOpen(operationNode(contract, operation))"
                      :aria-label="`${isOpen(operationNode(contract, operation)) ? 'Replier' : 'Déplier'} ${operation.method} ${operation.path}`"
                      @click="toggle(operationNode(contract, operation))"
                    >
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                        <path :d="chevron(isOpen(operationNode(contract, operation)))" />
                      </svg>
                    </button>
                    <span v-else class="crow__toggle" aria-hidden="true" />
                    <button
                      type="button"
                      class="crow__main"
                      :class="{ 'crow__main--empty': operation.requests.length === 0 }"
                      :aria-label="operationLabel(contract, operation)"
                      :title="
                        operation.summary
                          ? `${operation.method} ${operation.path} · ${operation.summary}`
                          : `${operation.method} ${operation.path}`
                      "
                      :disabled="operation.requests.length === 0 && !creatable(contract, operation)"
                      :draggable="operation.requests.length > 0 || creatable(contract, operation)"
                      @dragstart="onOperationDragStart($event, contract, operation)"
                      @keydown="onOperationKeydown($event, contract, operation)"
                      @click="onOperation(contract, operation)"
                      @dblclick="
                        operation.requests.length > 0 && onOperation(contract, operation, false)
                      "
                    >
                      <span class="crow__method" aria-hidden="true">{{ operation.method }}</span>
                      {{ " " }}
                      <span class="crow__name" aria-hidden="true">{{ operation.path }}</span>
                      {{ " " }}
                      <span
                        v-if="operation.requests.length === 0 && creatable(contract, operation)"
                        class="crow__hint"
                        aria-hidden="true"
                        >Créer</span
                      >
                      <template v-else-if="operation.requests.length > 0">
                        <span
                          v-if="examplesOf(operation).length > 0"
                          class="crow__examples"
                          :title="`${String(examplesOf(operation).length)} réponse(s) attendue(s)`"
                          aria-hidden="true"
                          >{{ examplesOf(operation).length }}</span
                        >
                        <StatusMark
                          class="crow__mark"
                          aria-hidden="true"
                          :status="endpointStatus(operation)"
                        />
                      </template>
                    </button>
                    <BaseMenu
                      v-if="operation.requests[0] || creatable(contract, operation)"
                      :items="operation.requests[0] ? endpointItems : operationItems"
                      :label="menuLabel(operation)"
                      align="end"
                      @select="(id) => onOperationMenu(id, contract, operation)"
                    >
                      <template #trigger="{ attrs }">
                        <button
                          type="button"
                          class="crow__more"
                          v-bind="attrs"
                          data-context-menu
                          :aria-label="menuLabel(operation)"
                        >
                          ⋯
                        </button>
                      </template>
                    </BaseMenu>
                  </div>
                  <ul
                    v-if="expandable(operation) && isOpen(operationNode(contract, operation))"
                    class="contracts__group contracts__group--traced"
                    style="--depth: 4"
                    :aria-label="`Réponses attendues et requêtes de ${operation.method} ${operation.path}`"
                  >
                    <li v-for="example in examplesOf(operation)" :key="`e${example.index}`">
                      <div
                        class="crow"
                        :class="{ 'crow--shown': exampleShown(operation, example) }"
                        style="--depth: 5"
                      >
                        <button
                          type="button"
                          class="crow__main crow__example"
                          :aria-label="`${exampleLabel(example)}, réponse attendue`"
                          @click="openExample(operation, example)"
                        >
                          <span
                            class="crow__lead crow__code"
                            :class="`crow__code--${family(example.status)}`"
                            aria-hidden="true"
                            >{{ example.status ?? "—" }}</span
                          >
                          {{ " " }}
                          <span class="crow__name" aria-hidden="true">{{
                            example.name || "Sans nom"
                          }}</span>
                        </button>
                      </div>
                    </li>
                    <LinkedRequestRow
                      v-for="request in operation.requests.slice(1)"
                      :key="request.path"
                      :request="request"
                      :project-id="projectId"
                      :depth="5"
                      :add-to-test="addToTest"
                      @action="onRequest"
                    />
                  </ul>
                </li>
              </ul>
            </li>
            <li v-if="contract.unplaced.length > 0">
              <div
                class="crow"
                :class="{
                  'crow--selected': !isOpen(unplacedNode(contract)) && holds(contract.unplaced),
                }"
                style="--depth: 3"
              >
                <button
                  type="button"
                  class="crow__main crow__resource"
                  :aria-expanded="isOpen(unplacedNode(contract))"
                  :title="
                    contract.error
                      ? 'Contrat illisible : ses requêtes ne sont pas rangées.'
                      : 'Requêtes dont l\'opération n\'est plus dans le contrat.'
                  "
                  @click="toggle(unplacedNode(contract))"
                >
                  <span class="crow__lead" aria-hidden="true">
                    <svg class="crow__chevron" width="12" height="12" viewBox="0 0 12 12">
                      <path :d="chevron(isOpen(unplacedNode(contract)))" />
                    </svg>
                  </span>
                  <span class="crow__name">Hors contrat</span>
                  <StatusCount
                    class="crow__count"
                    :count="
                      countStatuses(
                        contract.unplaced.map((r) => r.path),
                        workbench.statuses[projectId],
                      )
                    "
                    :fallback="contract.unplaced.length"
                  />
                </button>
              </div>
              <ul
                v-if="isOpen(unplacedNode(contract))"
                class="contracts__group contracts__group--traced"
                style="--depth: 3"
              >
                <LinkedRequestRow
                  v-for="request in contract.unplaced"
                  :key="request.path"
                  :request="request"
                  :project-id="projectId"
                  :depth="4"
                  :add-to-test="addToTest"
                  show-method
                  @action="onRequest"
                />
              </ul>
            </li>
          </ul>
        </li>
      </ul>
      <button
        v-else
        type="button"
        class="contracts__ghost"
        aria-haspopup="dialog"
        @click="onAdd('text')"
      >
        <span class="contracts__lead" aria-hidden="true">+</span>
        Ajouter un contrat
      </button>
    </div>
    <ContractDialog
      v-model:text="text"
      :mode="mode"
      :error="error"
      :busy="busy"
      @close="adding.close"
      @submit="adding.submit"
      @file="adding.pickFile"
      @mode="adding.switchMode"
    />
    <NameDialog
      :open="renaming !== null"
      title="Renommer"
      label="Nouveau nom"
      :initial="renaming?.name ?? ''"
      submit-label="Renommer"
      :error="renameError"
      @close="renaming = null"
      @submit="rename"
    />
    <TrialFilingDialog
      v-if="filing"
      :open="filing !== null"
      :project-id="projectId"
      :contract="filing"
      @close="filing = null"
    />
  </section>
</template>

<style scoped>
.contracts {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.contracts__tool {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.contracts__tool path {
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.contracts__tool:hover,
.contracts__tool[aria-expanded="true"] {
  background: var(--tree-hover);
}

.contracts__tool:focus-visible,
.contracts__ghost:focus-visible,
.contract-row__chevron:focus-visible,
.contract-row__main:focus-visible,
.contract-row__more:focus-visible,
.crow__toggle:focus-visible,
.crow__main:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.contracts__body {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.contracts__body::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.contracts__list,
.contracts__group,
.contracts__list > li,
.contracts__group > li {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 1.2-h : trait de rattachement sous le chevron du contrat, de la ressource ou de l'opération
   ouverts, sur toute la hauteur de leurs enfants. */
.contracts__group--traced {
  position: relative;
}

.contracts__group--traced::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) * var(--depth) + var(--tree-lead) / 2);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

/* Ligne d'ajout d'un projet sans contrat, sur les lignes de premier niveau. */
.contracts__ghost {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0 calc(var(--tree-pad) + var(--tree-indent) * 2);
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  font-weight: 400;
  text-align: left;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.contracts__ghost:hover {
  background: var(--tree-hover);
}

.contracts__lead {
  flex: none;
  width: var(--tree-lead);
  text-align: center;
}

/* Contrat (1.2-h) : chevron en tête, nom en 600, version en texte estompé au bord droit. */
.contract-row {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * var(--depth));
  border-radius: var(--radius-md);
}

.contract-row:hover {
  background: var(--tree-hover);
}

.contract-row--selected {
  background: var(--color-accent-soft);
}

.contract-row__main {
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
  font-weight: 600;
  color: var(--color-text);
  text-align: left;
  cursor: pointer;
}

/* Chevron du contrat, dans la colonne de tête ; la cible garde 24 px par son pseudo-élément. */
.contract-row__chevron,
.crow__toggle {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: var(--tree-lead);
  height: var(--tree-lead);
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
}

.contract-row__chevron::after,
.crow__toggle::after {
  content: "";
  position: absolute;
  inset: -0.3125rem;
}

.contract-row__chevron path,
.crow__toggle path,
.crow__chevron {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.contract-row__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contract-row__version {
  flex: none;
  margin-left: auto;
  padding-right: 0.375rem;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.contract-row__invalid {
  color: var(--color-danger);
}

/* ⋯ du contrat : au survol, au focus ou sur le contrat ouvert dans un onglet ; caché, il ne prend
   aucune largeur (1.2-h : la version garde le bord droit). */
.contract-row__more {
  height: var(--control-xs);
  flex: none;
  width: 0;
  overflow: hidden;
  opacity: 0;
  border: 0;
  background: none;
  padding: 0.125rem 0;
  color: var(--color-muted);
  cursor: pointer;
}

.contract-row:hover .contract-row__more,
.contract-row:focus-within .contract-row__more,
.contract-row--selected .contract-row__more,
.contract-row__more[aria-expanded="true"] {
  width: 1.5rem;
  opacity: 1;
}

/* ▶ du contrat (X7) : caché, il ne prend aucune largeur ; visible au survol, au focus et sur la
   ligne active, cible de 24 × 24 px. */
.contract-row__run {
  display: grid;
  flex: none;
  place-items: center;
  box-sizing: border-box;
  width: 0;
  height: var(--control-sm);
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
  cursor: pointer;
  opacity: 0;
}

.contract-row:hover .contract-row__run,
.contract-row:focus-within .contract-row__run,
.contract-row--selected .contract-row__run {
  width: var(--control-sm);
  border: 1px solid var(--color-border-control);
  opacity: 1;
}

.contract-row__run path {
  fill: var(--color-text);
}

.contract-row__run:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

/* Ressources, opérations, réponses attendues et « Hors contrat » : même grille que
   l'arborescence (1.2-h), retrait de 20 px par niveau. Une opération garde la colonne de tête
   pour son chevron, puis sa méthode. */
.crow {
  display: flex;
  align-items: center;
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * var(--depth));
  border-radius: var(--radius-md);
}

.crow--operation {
  gap: var(--tree-gap);
}

.crow:hover {
  background: var(--tree-hover);
}

.crow--selected {
  background: var(--color-accent-soft);
}

/* Lot J : une requête glissée sera rangée sous cette opération. */
.crow--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

span.crow__toggle {
  cursor: default;
}

.crow__main {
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

/* Une ressource ou « Hors contrat » en 600, comme un dossier ; une opération en 400. */
.crow__resource {
  font-weight: 600;
}

.crow__main:disabled {
  cursor: default;
}

/* Opération sans requête : estompée, « Créer » au survol (RC3). */
.crow__main--empty {
  color: var(--color-muted);
}

.crow__lead {
  display: inline-grid;
  flex: none;
  place-items: center;
  min-width: var(--tree-lead);
  height: var(--tree-lead);
}

.crow__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crow__mark {
  margin-left: auto;
}

/* Nombre de réponses attendues de l'endpoint (E1), estompé comme un compte. */
.crow__examples {
  margin-left: auto;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}

.crow__examples + .crow__mark {
  margin-left: 0;
}

/* ⋯ de l'endpoint : dans l'ordre de tabulation, visible au survol ou au focus ; caché, il ne
   prend aucune largeur (comme les actions d'un projet), le chemin garde sa place. */
.crow__more {
  height: var(--control-xs);
  flex: none;
  width: 0;
  overflow: hidden;
  opacity: 0;
  border: 0;
  background: none;
  padding: 0.125rem 0;
  color: var(--color-muted);
  cursor: pointer;
}

.crow:hover .crow__more,
.crow:focus-within .crow__more,
.crow__more[aria-expanded="true"] {
  width: 1.5rem;
  opacity: 1;
}

/* Réponse attendue : code coloré par famille (comme ExpectedResponses), puis son nom (E2). */
.crow__code {
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.crow__code--2xx {
  color: var(--color-success);
}

.crow__code--3xx {
  color: var(--color-link);
}

.crow__code--4xx,
.crow__code--5xx {
  color: var(--color-danger);
}

/* Réponse attendue ouverte : la forme unique d'une sélection (DE7, DI4). */
.crow--shown {
  background: var(--color-accent-soft);
}

.crow__example {
  font-size: var(--text-small);
}

/* Compte et marque : StatusCount (texte estompé, puis ✓ ou ✕) ; ne pas les fixer ici. */
.crow__count {
  margin-left: auto;
}

.crow__hint {
  margin-left: auto;
  padding-right: 0.375rem;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-link);
  opacity: 0;
}

.crow:hover .crow__hint,
.crow__main:focus-visible .crow__hint {
  opacity: 1;
}

/* Méthode d'une opération (1.2-h) : 40 px, mono 11 px, estompée, sans couleur par méthode. */
.crow__method {
  flex: none;
  width: 2.5rem;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.02em;
  color: var(--color-muted);
}

/* Estompée par la couleur, pas par l'opacité : le texte garde 4,5:1 (DI2). */
.crow__main--empty .crow__method {
  color: var(--color-muted);
}
</style>
