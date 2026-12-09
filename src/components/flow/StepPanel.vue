<script setup lang="ts">
/**
 * Étape choisie (4.3-c, 4.3-g, 4.3-b quater) : un formulaire par nature. Une requête montre ses
 * entrées (« ← étape · source »), ses extractions et ses assertions, et s'ouvre dans l'éditeur ;
 * une condition, une boucle, une attente, une variable, un script, un test existant ou un template
 * se règlent ici. « Si cette étape échoue » et la suite (« puis → ») valent pour toute étape. Les
 * modifications vont au brouillon du schéma, qui s'enregistre seul.
 */
import { computed, ref, useId, watch } from "vue";

import StepExecution from "@/components/flow/StepExecution.vue";
import UiExecution from "@/components/flow/UiExecution.vue";
import UiStepEditor from "@/components/flow/UiStepEditor.vue";
import NatureForm from "@/components/home/NatureForm.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import { OPERATORS } from "@/lib/assertions";
import { formatMs, following, stepName, stepRequest, stepKindLabel } from "@/lib/flow";
import { onTablistKeydown } from "@/lib/tablist";
import { useContractsStore } from "@/stores/contracts";
import { useStepsStore } from "@/stores/steps";
import { useImportStore } from "@/stores/imports";
import { type StepPanelTab, useFlowsStore } from "@/stores/flows";
import { useTemplatesStore } from "@/stores/templates";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  Flow,
  FlowCheck,
  FlowStep,
  OnFailure,
  RunItem,
  Scalar,
  TestView,
  TreeNode,
} from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    projectId: string;
    path: string;
    view: TestView;
    flow: Flow;
    step: FlowStep;
    /** Ligne du dernier run qui a joué l'étape (4.3-d), `null` sans exécution. */
    item?: RunItem | null;
    /** Fin et révision de ce run. */
    finishedAt?: number | null;
    revision?: number;
  }>(),
  { item: null, finishedAt: null, revision: 0 },
);

const flows = useFlowsStore();
const imports = useImportStore();
const contracts = useContractsStore();
const workbench = useWorkbenchStore();
const templates = useTemplatesStore();
const toasts = useToastStore();
const steps = useStepsStore();

// --- Étape d'une nature du catalogue (V6 lot B2 : SQL, Batch…) ----------------------------------

/** Définition de la nature de l'étape, d'après le catalogue du projet. */
const natureDef = computed(() => {
  const step = props.step;
  if (step.kind !== "nature") return null;
  return steps.viewOf(props.projectId)?.natures.find((n) => n.id === step.nature) ?? null;
});

watch(
  () => (props.step.kind === "nature" ? props.projectId : null),
  (project) => {
    if (project !== null && steps.viewOf(project) === null)
      void steps.loadFor(project).catch(() => undefined);
  },
  { immediate: true },
);

/** Marque d'une variable, écrite dans l'aide (une interpolation ne peut pas la contenir). */
const VARIABLE_MARK = "{{variables}}";

const natureValues = computed({
  get: () => (props.step.kind === "nature" ? props.step.values : {}),
  set: (values: Record<string, string>) => {
    update((s) => {
      if (s.kind === "nature") s.values = values;
    });
  },
});

const index = computed(() => props.flow.steps.findIndex((s) => s.id === props.step.id));
const request = computed(() => stepRequest(props.step, props.view.steps));
const info = computed(() => props.view.info.find((i) => i.id === props.step.id) ?? null);

/** Étape à réécrire (2.3-e) : la proposition couvre tout le script. */
const rewriteProposed = computed(() => {
  const r = info.value?.rewrite;
  return r !== undefined && r.total > 0 && r.covered === r.total && r.rows.length > 0;
});

/** « Accepter la proposition » ou « Réécrire en JavaScript » : le brouillon est d'abord enregistré. */
async function rewrite(choice: "proposal" | "javascript"): Promise<void> {
  try {
    await flows.save(props.projectId, props.path);
    await imports.rewriteStep(props.projectId, { path: props.path, id: props.step.id }, choice);
  } catch (error) {
    toasts.showError(error);
  }
}
const justInserted = computed(
  () => flows.inserted[flows.key(props.projectId, props.path)] === props.step.id,
);

// --- Exécution de l'étape (4.3-d) : onglets Résultat, Envoyé, Réponse, puis Définition ----------

/** Une ligne qui joue une requête du projet : son échange est gardé par le cœur (E9). */
const exchanged = computed(
  () =>
    props.item !== null &&
    !props.item.path.includes("#") &&
    (props.item.kind === "request" || props.item.kind === "wait"),
);

const TAB_LABELS: Record<StepPanelTab, string> = {
  result: "Résultat",
  sent: "Envoyé",
  response: "Réponse",
  actions: "Actions",
  console: "Console",
  network: "Réseau",
  definition: "Définition",
};

/** Libellé d'un onglet ; console et réseau d'une étape IHM avec leur nombre (4.3-i). */
function tabLabel(tab: StepPanelTab): string {
  const ui = props.item?.ui;
  if (ui && tab === "console") return `Console ${String(ui.console.length)}`;
  if (ui && tab === "network") return `Réseau ${String(ui.network.length)}`;
  return TAB_LABELS[tab];
}

/** Onglets montrés : seulement pour une étape exécutée ; Envoyé et Réponse pour une requête ;
 * Actions, Console et Réseau pour une étape IHM (4.3-i). */
const tabs = computed<StepPanelTab[]>(() => {
  if (props.item === null || justInserted.value) return [];
  if (props.item.ui) return ["result", "actions", "console", "network", "definition"];
  return exchanged.value ? ["result", "sent", "response", "definition"] : ["result", "definition"];
});

/** Étape IHM du brouillon, pour son exécution et sa définition. */
const uiStep = computed(() => (props.step.kind === "ui" ? props.step : null));
const UI_TABS = ["result", "actions", "console", "network"] as const;
type UiTab = (typeof UI_TABS)[number];
function isUiTab(tab: StepPanelTab): tab is UiTab {
  return (UI_TABS as readonly string[]).includes(tab);
}

/** Onglet choisi, gardé d'une étape à l'autre ; la définition seule sans exécution. */
const shownTab = computed<StepPanelTab>(() =>
  tabs.value.includes(flows.panelTab) ? flows.panelTab : (tabs.value[0] ?? "definition"),
);

const tabsId = useId();

/** « ✓ Réussie · 201 · 52 ms » : le verdict de la ligne du run, en tête du panneau. */
const verdict = computed(() => {
  const item = props.item;
  if (item === null) return null;
  const facts = [
    item.httpStatus === null ? null : String(item.httpStatus),
    item.durationMs === null ? null : formatMs(item.durationMs),
    item.kind === "request" ? null : item.detail,
  ].filter((fact) => fact !== null && fact !== "");
  switch (item.status) {
    case "passed":
      return { mark: "✓", label: "Réussie", tone: "ok", facts };
    case "failed":
      return { mark: "✕", label: "En échec", tone: "ko", facts };
    case "error":
      return { mark: "✕", label: "En erreur", tone: "ko", facts };
    case "skipped":
      return { mark: "–", label: "Non jouée", tone: "muted", facts: [] };
    case "running":
      return { mark: "◐", label: "En cours…", tone: "muted", facts: [] };
    case "pending":
      return { mark: "…", label: "En attente", tone: "muted", facts: [] };
    case "cancelled":
      return { mark: "–", label: "Annulée", tone: "muted", facts: [] };
  }
});

/** Remplace l'étape dans le brouillon. */
function update(change: (step: FlowStep) => void): void {
  const copy = JSON.parse(JSON.stringify(props.step)) as FlowStep;
  change(copy);
  flows.setStep(props.projectId, props.path, copy);
}

/** Cibles possibles d'un renvoi : les autres étapes, puis les fins. */
const targets = computed(() => [
  ...props.flow.steps
    .map((s, i) => ({ id: s.id, label: `${String(i + 1)} · ${stepName(s, props.view.steps)}` }))
    .filter((t) => t.id !== props.step.id),
  { id: "end", label: "Fin ✓" },
  { id: "fail", label: "Fin en échec" },
]);

const next = computed({
  get: () => props.step.next ?? following(props.flow, index.value),
  set: (value: string) => {
    update((s) => {
      s.next = value;
    });
  },
});

const otherwise = computed({
  get: () =>
    props.step.kind === "condition"
      ? (props.step.otherwise ?? following(props.flow, index.value))
      : "",
  set: (value: string) => {
    update((s) => {
      if (s.kind === "condition") s.otherwise = value;
    });
  },
});

const onFailure = computed({
  get: () => props.step.onFailure ?? "",
  set: (value: OnFailure | "") => {
    update((s) => {
      if (value === "") delete s.onFailure;
      else s.onFailure = value;
    });
  },
});

/** Valeur saisie d'une condition : un nombre, un booléen, sinon un texte. */
function scalarOf(text: string): Scalar {
  const trimmed = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  return text;
}

function valueText(check: FlowCheck): string {
  return check.value === undefined || check.value === null ? "" : String(check.value);
}

function setCheck(change: (check: FlowCheck) => void): void {
  update((s) => {
    if (s.kind === "condition" || s.kind === "wait") change(s.check);
  });
}

/** Tests du référentiel, pour « Test existant ». */
const tests = computed(() => {
  const out: { path: string; name: string }[] = [];
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.kind !== "folder") continue;
      if (node.test && node.path !== props.path) out.push({ path: node.path, name: node.path });
      walk(node.children);
    }
  };
  walk(workbench.trees[props.projectId]?.tests ?? []);
  return out;
});

const templateList = computed(() => templates.list(props.projectId));
const templateView = computed(() =>
  props.step.kind === "template" && props.step.template !== ""
    ? templates.view(props.projectId, props.step.template)
    : null,
);
watch(
  () => (props.step.kind === "template" ? props.step.template : ""),
  (template) => {
    if (template !== "" && !templates.view(props.projectId, template))
      void templates.read(props.projectId, template).catch(() => undefined);
  },
  { immediate: true },
);

/** Étapes après la boucle, pour « jusqu'à l'étape ». */
const after = computed(() =>
  props.flow.steps
    .map((s, i) => ({ id: s.id, label: `${String(i + 1)} · ${stepName(s, props.view.steps)}`, i }))
    .filter((s) => s.i > index.value),
);

function sourceName(id: string | null): string {
  if (id === null) return "environnement";
  const step = props.flow.steps.find((s) => s.id === id);
  return step ? stepName(step, props.view.steps) : id;
}

function operatorLabel(id: string): string {
  return OPERATORS.find((o) => o.id === id)?.label ?? id;
}

async function remove(): Promise<void> {
  try {
    await flows.remove(props.projectId, props.path, props.step.id);
  } catch (caught) {
    toasts.show(caught instanceof Error ? caught.message : String(caught), { tone: "error" });
  }
}

function openRequest(): void {
  if (request.value) void workbench.openRequest(props.projectId, request.value.path);
}

async function attempt(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (caught) {
    toasts.show(caught instanceof Error ? caught.message : String(caught), { tone: "error" });
  }
}

// --- Étape insérée (4.3-b quater) : service, opération, données disponibles, enchaînement ------

/** Contrats lisibles du projet, pour « Service ». */
const services = computed(() =>
  (contracts.lists[props.projectId] ?? []).filter((c) => c.error === null),
);
watch(
  () => justInserted.value && props.step.kind === "request",
  (shown) => {
    if (shown && !contracts.lists[props.projectId])
      void contracts.loadList(props.projectId).catch(() => undefined);
  },
  { immediate: true },
);
const service = ref("");
const operations = computed(
  () =>
    services.value
      .find((c) => c.path === service.value)
      ?.resources.flatMap((r) => r.operations)
      .filter((o) => o.supported) ?? [],
);

function chooseOperation(key: string): void {
  if (key === "" || service.value === "") return;
  void attempt(() =>
    flows.fromOperation(props.projectId, props.path, props.step.id, service.value, key),
  );
}

// --- Étape SOAP (V5, 4.3-f) : service WSDL et opération ------------------------------------

const soap = computed(() => (request.value?.protocol === "soap" ? request.value.soap : undefined));
watch(
  () => soap.value !== undefined,
  (shown) => {
    if (shown && !contracts.lists[props.projectId])
      void contracts.loadList(props.projectId).catch(() => undefined);
  },
  { immediate: true },
);
/** Contrats WSDL lisibles du projet. */
const soapServices = computed(() => services.value.filter((c) => c.wsdl));
/** Service choisi : celui de l'étape, ou celui qu'on vient de choisir (avant l'opération). */
const pickedService = ref<string | null>(null);
const soapService = computed(() => pickedService.value ?? soap.value?.service ?? "");
watch(
  () => props.step.id,
  () => {
    pickedService.value = null;
  },
);
const soapOperations = computed(
  () =>
    soapServices.value
      .find((c) => c.path === soapService.value)
      ?.resources.flatMap((r) => r.operations) ?? [],
);

/** V5 lot B (3.4-c) : WS-Security de l'étape SOAP, en lignes cochées ; vide sans WS-Security. */
const wsseItems = computed(() => {
  const user = request.value?.wsseUser;
  const security = soap.value?.security;
  if (user === undefined || !security) return [];
  return [
    {
      label: "Jeton d'identité (UsernameToken)",
      detail: `${user === "" ? "identifiant à saisir" : user} · mot de passe ${security.digest ? "condensé" : "en clair"}`,
      on: security.usernameToken,
    },
    { label: "Horodatage", detail: `valable ${String(security.ttl)} s`, on: security.timestamp },
    {
      label: "Signature",
      detail: "avec le certificat client de l'environnement",
      on: security.sign,
    },
    { label: "Chiffrement", detail: "à venir", on: false },
  ];
});

/** Ce que WS-Security ajoute à l'enveloppe (3.4-c), en abrégé. */
const wsseOutline = computed(() => {
  const security = soap.value?.security;
  if (!security || wsseItems.value.length === 0) return "";
  const lines = ["<soap:Header>", "  <wsse:Security>"];
  if (security.timestamp || security.sign) lines.push("    <wsu:Timestamp>…");
  if (security.usernameToken) lines.push("    <wsse:UsernameToken>…");
  if (security.sign) lines.push("    <ds:Signature>…");
  lines.push("  </wsse:Security>", "</soap:Header>");
  return lines.join("\n");
});

function chooseSoapService(path: string): void {
  pickedService.value = path;
}

function chooseSoapOperation(key: string): void {
  const contract = soapService.value;
  if (key === "" || contract === "") return;
  void attempt(() =>
    flows.fromOperation(props.projectId, props.path, props.step.id, contract, key),
  );
}

const available = computed(() => info.value?.available ?? []);

/** « Après « … », puis vers « … ». » : l'étape qui mène ici et la suite. */
const linkedFrom = computed(() => {
  const at = props.flow.steps.findIndex(
    (s, i) =>
      s.id !== props.step.id &&
      (following(props.flow, i) === props.step.id ||
        (s.kind === "condition" && s.otherwise === props.step.id)),
  );
  const step = props.flow.steps[at];
  return step ? `« ${stepName(step, props.view.steps)} »` : "le départ";
});
const linkedTo = computed(() => {
  const id = following(props.flow, index.value);
  const step = props.flow.steps.find((s) => s.id === id);
  if (step) return `« ${stepName(step, props.view.steps)} »`;
  return id === "fail" ? "« Fin en échec »" : "la fin";
});
</script>

<template>
  <section class="panel" :aria-label="`Étape ${index + 1}`">
    <header class="panel__head">
      <span class="panel__kind">Étape · {{ soap ? "SOAP" : stepKindLabel(step) }}</span>
      <span v-if="justInserted && !soap?.operation" class="panel__new">à configurer</span>
    </header>
    <label v-if="step.kind !== 'request'" class="panel__field">
      <span class="panel__label">Nom</span>
      <input
        class="panel__input"
        :value="step.name"
        @input="update((s) => (s.name = ($event.target as HTMLInputElement).value))"
      />
    </label>
    <h3 v-else class="panel__title">{{ stepName(step, view.steps) }}</h3>

    <!-- Exécution (4.3-d) : verdict de la dernière exécution, puis ses onglets. -->
    <template v-if="verdict && tabs.length > 0">
      <p class="panel__verdict" :class="`panel__verdict--${verdict.tone}`">
        <span aria-hidden="true">{{ verdict.mark }}</span> <b>{{ verdict.label }}</b>
        <span v-if="verdict.facts.length > 0" class="panel__facts">
          · {{ verdict.facts.join(" · ") }}</span
        >
      </p>
      <div
        class="panel__tabs"
        role="tablist"
        aria-label="Exécution de l'étape"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="t in tabs"
          :id="`${tabsId}-${t}`"
          :key="t"
          type="button"
          role="tab"
          class="panel__tab"
          :aria-selected="shownTab === t"
          :aria-controls="`${tabsId}-panel`"
          :tabindex="shownTab === t ? 0 : -1"
          @click="flows.panelTab = t"
        >
          {{ tabLabel(t) }}
        </button>
      </div>
      <div
        v-if="item && shownTab !== 'definition'"
        :id="`${tabsId}-panel`"
        role="tabpanel"
        class="panel__tabpanel"
        :aria-labelledby="`${tabsId}-${shownTab}`"
        tabindex="0"
      >
        <UiExecution
          v-if="item.ui && uiStep && isUiTab(shownTab)"
          :project-id="projectId"
          :item="item"
          :actions="uiStep.actions"
          :tab="shownTab"
        />
        <StepExecution
          v-else-if="shownTab === 'result' || shownTab === 'sent' || shownTab === 'response'"
          :project-id="projectId"
          :item="item"
          :tab="shownTab"
          :finished-at="finishedAt"
          :revision="revision"
        />
        <BaseButton v-if="request" variant="link" @click="openRequest"
          >Ouvrir dans l'éditeur</BaseButton
        >
      </div>
    </template>

    <div
      v-if="shownTab === 'definition'"
      :id="tabs.length > 0 ? `${tabsId}-panel` : undefined"
      :role="tabs.length > 0 ? 'tabpanel' : undefined"
      :aria-labelledby="tabs.length > 0 ? `${tabsId}-definition` : undefined"
      class="panel__definition"
    >
      <!-- Requête (4.3-c) -->
      <template v-if="step.kind === 'request' && request">
        <!-- V5 (4.3-f) : étape SOAP, service et opération d'un contrat WSDL, puis l'enveloppe. -->
        <template v-if="soap">
          <label class="panel__field">
            <span class="panel__label">Service</span>
            <select
              class="panel__select"
              :value="soap.service"
              @change="chooseSoapService(($event.target as HTMLSelectElement).value)"
            >
              <option value="">Choisir un contrat WSDL…</option>
              <option v-for="c in soapServices" :key="c.path" :value="c.path">
                {{ c.version === "" ? c.name : `${c.name} v${c.version}` }} · contrat WSDL
              </option>
            </select>
          </label>
          <p v-if="soapServices.length === 0" class="panel__muted">
            Aucun contrat WSDL dans le projet : ajoutez-en un depuis la barre latérale, ou écrivez
            l'enveloppe dans l'éditeur.
          </p>
          <label class="panel__field">
            <span class="panel__label">Opération</span>
            <select
              class="panel__select"
              :value="soap.operation"
              :disabled="soapService === ''"
              @change="chooseSoapOperation(($event.target as HTMLSelectElement).value)"
            >
              <option value="">
                {{ soapService === "" ? "après le choix du service" : "Choisir une opération…" }}
              </option>
              <option v-for="o in soapOperations" :key="o.key" :value="o.key">{{ o.key }}</option>
            </select>
          </label>
          <!-- V5 lot B (3.4-c) : WS-Security remplace l'authentification du projet. -->
          <div class="panel__block">
            <p class="panel__label">Authentification</p>
            <p v-if="wsseItems.length > 0" class="panel__muted">remplace celle du projet</p>
            <template v-if="wsseItems.length > 0">
              <p class="panel__line"><b>WS-Security</b></p>
              <p
                v-for="part in wsseItems"
                :key="part.label"
                class="panel__line panel__wsse"
                :class="{ 'panel__wsse--off': !part.on }"
              >
                <span class="panel__wsse-mark" aria-hidden="true">{{ part.on ? "✓" : "" }}</span>
                <span>{{ part.label }}</span>
                <span v-if="part.on || part.label === 'Chiffrement'" class="panel__muted">{{
                  part.detail
                }}</span>
                <span class="visually-hidden">{{ part.on ? "activé" : "désactivé" }}</span>
              </p>
            </template>
            <p v-else class="panel__muted">
              Celle de la requête ou du projet ; WS-Security se règle dans l'éditeur.
            </p>
          </div>
          <div v-if="wsseOutline !== ''" class="panel__block">
            <p class="panel__label">Ajouté à l'enveloppe</p>
            <pre class="panel__code panel__code--shown">{{ wsseOutline }}</pre>
            <p class="panel__muted">À chaque envoi ; « Envoyé » montre l'enveloppe complète.</p>
          </div>
          <div class="panel__block">
            <p class="panel__label">Enveloppe</p>
            <pre class="panel__code panel__code--shown">{{ request.envelope }}</pre>
          </div>
        </template>
        <p v-else class="panel__url">
          <b>{{ request.method }}</b> <code>{{ request.url }}</code>
        </p>
        <!-- Requête insérée (4.3-b quater) : service, opération et données déjà disponibles. -->
        <template v-if="justInserted && !soap">
          <label class="panel__field">
            <span class="panel__label">Service</span>
            <select v-model="service" class="panel__select">
              <option value="">Choisir un contrat…</option>
              <option v-for="c in services" :key="c.path" :value="c.path">
                {{ c.deduced || c.version === "" ? c.name : `${c.name} v${c.version}` }}
              </option>
            </select>
          </label>
          <p v-if="services.length === 0" class="panel__muted">
            Aucun contrat dans le projet : réglez la requête dans l'éditeur, ou ajoutez un contrat
            depuis la barre latérale.
          </p>
          <label class="panel__field">
            <span class="panel__label">Opération</span>
            <select
              class="panel__select"
              :disabled="service === ''"
              @change="chooseOperation(($event.target as HTMLSelectElement).value)"
            >
              <option value="">
                {{ service === "" ? "après le choix du service" : "Choisir une opération…" }}
              </option>
              <option v-for="o in operations" :key="o.key" :value="o.key">
                {{ o.summary ? `${o.key} · ${o.summary}` : o.key }}
              </option>
            </select>
          </label>
          <div class="panel__block">
            <p class="panel__label">Données disponibles à ce point</p>
            <p v-for="d in available" :key="d.name" class="panel__line panel__line--row">
              <span
                ><code>{{ d.name }}</code> de « {{ sourceName(d.from) }} »</span
              >
              <BaseButton variant="link" @click="attempt(() => flows.copyVariable(d.name))"
                >Utiliser</BaseButton
              >
            </p>
            <p v-if="available.length === 0" class="panel__muted">
              Aucune valeur extraite avant cette étape.
            </p>
          </div>
        </template>
        <div v-if="info?.inputs.length" class="panel__block">
          <p class="panel__label">Entrées</p>
          <p v-for="input in info.inputs" :key="input.name" class="panel__line">
            <code>{{ input.name }}</code> ← {{ sourceName(input.from) }} · {{ input.source }}
          </p>
        </div>
        <div class="panel__block">
          <p class="panel__label">Extraire pour les étapes suivantes</p>
          <p v-for="e in request.extracts" :key="e.name" class="panel__line">
            <code>{{ e.name }}</code> ← {{ e.source }}
          </p>
          <p v-if="request.extracts.length === 0" class="panel__muted">Aucune valeur extraite.</p>
        </div>
        <div class="panel__block">
          <p class="panel__label">Assertions · {{ request.assertions.length }}</p>
          <p v-for="a in request.assertions" :key="a.id" class="panel__line">
            <template v-if="soap && a.target === '//Fault' && a.operator === 'isUndefined'"
              >SOAP Fault absent</template
            >
            <template v-else>
              <code>{{ a.target }}</code> {{ operatorLabel(a.operator) }}
              {{ a.value === undefined || a.value === null ? "" : String(a.value) }}
            </template>
          </p>
        </div>
        <div v-if="soap" class="panel__block">
          <p class="panel__label">Options SOAP</p>
          <p class="panel__line panel__line--row">
            <span>WS-Addressing</span>
            <span class="panel__muted">{{
              soap.addressing ? "Action et MessageID ajoutés" : "non"
            }}</span>
          </p>
          <p class="panel__line panel__line--row">
            <span>Pièces jointes</span>
            <span class="panel__muted">{{
              soap.attachments.length === 0
                ? "aucune"
                : `MTOM · ${String(soap.attachments.length)} fichier${soap.attachments.length > 1 ? "s" : ""}`
            }}</span>
          </p>
        </div>
        <BaseButton variant="link" @click="openRequest">Ouvrir dans l'éditeur</BaseButton>
      </template>

      <!-- Condition (4.3-a « Si … aller à ») et attente -->
      <template v-if="step.kind === 'condition' || step.kind === 'wait'">
        <div class="panel__block">
          <p class="panel__label">{{ step.kind === "wait" ? "Jusqu'à ce que" : "Condition" }}</p>
          <div class="panel__row">
            <input
              class="panel__input"
              aria-label="Cible : status, body.chemin, headers.Nom ou vars.nom"
              :value="step.check.target"
              @input="setCheck((c) => (c.target = ($event.target as HTMLInputElement).value))"
            />
            <select
              class="panel__select"
              aria-label="Opérateur"
              :value="step.check.operator"
              @change="
                setCheck(
                  (c) =>
                    (c.operator = ($event.target as HTMLSelectElement)
                      .value as FlowCheck['operator']),
                )
              "
            >
              <option v-for="o in OPERATORS" :key="o.id" :value="o.id">{{ o.label }}</option>
            </select>
            <input
              class="panel__input"
              aria-label="Valeur"
              :value="valueText(step.check)"
              @input="
                setCheck((c) => (c.value = scalarOf(($event.target as HTMLInputElement).value)))
              "
            />
          </div>
          <p class="panel__muted">
            Sur la réponse de la dernière requête (status, body.…, headers.…) ou une variable
            (vars.nom). Une condition ne fait jamais échouer le test.
          </p>
        </div>
      </template>
      <template v-if="step.kind === 'wait'">
        <div class="panel__row">
          <label class="panel__field">
            <span class="panel__label">Toutes les (s)</span>
            <input
              class="panel__input"
              type="number"
              min="0"
              max="60"
              step="0.5"
              :value="step.intervalMs / 1000"
              @input="
                update((s) => {
                  if (s.kind === 'wait')
                    s.intervalMs = Math.round(
                      Number(($event.target as HTMLInputElement).value) * 1000,
                    );
                })
              "
            />
          </label>
          <label class="panel__field">
            <span class="panel__label">Essais au plus</span>
            <input
              class="panel__input"
              type="number"
              min="1"
              max="100"
              :value="step.attempts"
              @input="
                update((s) => {
                  if (s.kind === 'wait')
                    s.attempts = Number(($event.target as HTMLInputElement).value);
                })
              "
            />
          </label>
        </div>
        <p v-if="request" class="panel__line">
          Renvoie <b>{{ request.method }}</b> <code>{{ request.url }}</code> à chaque essai.
          <BaseButton variant="link" @click="openRequest">Ouvrir la requête</BaseButton>
        </p>
      </template>

      <!-- Boucle -->
      <template v-if="step.kind === 'loop'">
        <fieldset class="panel__block panel__set">
          <legend class="panel__label">Répéter</legend>
          <label class="panel__radio">
            <input
              type="radio"
              :checked="step.list === undefined"
              @change="
                update((s) => {
                  if (s.kind === 'loop') {
                    delete s.list;
                    s.count ??= 3;
                  }
                })
              "
            />
            N fois
          </label>
          <label class="panel__radio">
            <input
              type="radio"
              :checked="step.list !== undefined"
              @change="
                update((s) => {
                  if (s.kind === 'loop') {
                    s.list = s.list ?? '';
                    delete s.count;
                  }
                })
              "
            />
            Pour chaque élément d'une liste
          </label>
          <input
            v-if="step.list === undefined"
            class="panel__input"
            type="number"
            min="1"
            max="1000"
            aria-label="Nombre de tours"
            :value="step.count ?? 1"
            @input="
              update((s) => {
                if (s.kind === 'loop') s.count = Number(($event.target as HTMLInputElement).value);
              })
            "
          />
          <input
            v-else
            class="panel__input"
            aria-label="Liste : {{nom}}, vars.nom ou body.chemin"
            placeholder="body.items ou {{ids}}"
            :value="step.list"
            @input="
              update((s) => {
                if (s.kind === 'loop') s.list = ($event.target as HTMLInputElement).value;
              })
            "
          />
        </fieldset>
        <label class="panel__field">
          <span class="panel__label">Élément rangé dans la variable</span>
          <input
            class="panel__input"
            :value="step.item"
            @input="
              update((s) => {
                if (s.kind === 'loop') s.item = ($event.target as HTMLInputElement).value;
              })
            "
          />
        </label>
        <label class="panel__field">
          <span class="panel__label">Répète les étapes jusqu'à</span>
          <select
            class="panel__select"
            :value="step.until ?? flow.steps[index + 1]?.id ?? ''"
            @change="
              update((s) => {
                if (s.kind === 'loop') s.until = ($event.target as HTMLSelectElement).value;
              })
            "
          >
            <option v-for="t in after" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </label>
      </template>

      <!-- Variable -->
      <template v-if="step.kind === 'variable'">
        <div class="panel__row">
          <label class="panel__field">
            <span class="panel__label">Variable</span>
            <input
              class="panel__input"
              :value="step.variable"
              @input="
                update((s) => {
                  if (s.kind === 'variable') s.variable = ($event.target as HTMLInputElement).value;
                })
              "
            />
          </label>
          <label class="panel__field panel__field--wide">
            <span class="panel__label">Valeur</span>
            <input
              class="panel__input"
              placeholder="{{prix}} ou {{$randomUUID}}"
              :value="step.value"
              @input="
                update((s) => {
                  if (s.kind === 'variable') s.value = ($event.target as HTMLInputElement).value;
                })
              "
            />
          </label>
        </div>
      </template>

      <!-- Étape à réécrire (Groovy de SoapUI, 2.3-e) -->
      <template v-if="step.kind === 'script' && step.rewrite">
        <p class="panel__warning">
          À réécrire : le test ne s'exécute pas tant que cette étape reste en
          {{ step.rewrite.language === "groovy" ? "Groovy" : step.rewrite.language }}.
        </p>
        <div class="panel__block">
          <p class="panel__label">Avant · Groovy</p>
          <pre class="panel__code panel__code--shown">{{ step.rewrite.code }}</pre>
        </div>
        <div v-if="rewriteProposed && info?.rewrite" class="panel__block">
          <p class="panel__label">Proposition d'Arnod · sans code</p>
          <p v-for="(row, i) in info.rewrite.rows" :key="i" class="panel__line">
            <b>{{ row.kind }}</b> {{ row.cells.join(" · ") }}
            <span v-if="row.note" class="panel__muted">{{ row.note }}</span>
          </p>
        </div>
        <p v-else class="panel__muted">
          Pas de proposition sans code : {{ info?.rewrite?.covered ?? 0 }} instruction(s) sur
          {{ info?.rewrite?.total ?? 0 }} ont un équivalent.
        </p>
        <div class="panel__actions">
          <BaseButton v-if="rewriteProposed" variant="primary" @click="rewrite('proposal')">
            Accepter la proposition
          </BaseButton>
          <BaseButton @click="rewrite('javascript')">Réécrire en JavaScript</BaseButton>
        </div>
      </template>

      <!-- Script (4.3-g) -->
      <template v-else-if="step.kind === 'script'">
        <label class="panel__field">
          <span class="panel__label">JavaScript</span>
          <textarea
            class="panel__code"
            spellcheck="false"
            rows="8"
            :value="step.code"
            @input="
              update((s) => {
                if (s.kind === 'script') s.code = ($event.target as HTMLTextAreaElement).value;
              })
            "
          />
        </label>
        <div class="panel__block">
          <p class="panel__label">À disposition</p>
          <p class="panel__line">
            <code>vars</code> — variables du test (<code>vars.set(nom, valeur)</code>)
          </p>
          <p class="panel__line"><code>response</code> — réponse de l'étape précédente</p>
          <p class="panel__line"><code>assert()</code> — échec explicite</p>
        </div>
        <p class="panel__muted">
          Exécution isolée : pas d'accès au disque ni au réseau, 2 s maximum. Pour un appel,
          utilisez une étape REST.
        </p>
      </template>

      <!-- Étape manuelle (V7 lot D1, 4.6-a) -->
      <template v-if="step.kind === 'manual'">
        <label class="panel__field">
          <span class="panel__label">Ce que la personne fait</span>
          <textarea
            class="panel__input"
            rows="3"
            placeholder="Sur le téléphone de test, ouvrir le SMS reçu après le paiement."
            :value="step.action"
            @input="
              update((s) => {
                if (s.kind === 'manual') s.action = ($event.target as HTMLTextAreaElement).value;
              })
            "
          />
        </label>
        <label class="panel__field">
          <span class="panel__label">Résultat attendu</span>
          <textarea
            class="panel__input"
            rows="3"
            placeholder="Le SMS cite la commande {{orderId}}."
            :value="step.expected"
            @input="
              update((s) => {
                if (s.kind === 'manual') s.expected = ($event.target as HTMLTextAreaElement).value;
              })
            "
          />
        </label>
        <div class="panel__block">
          <p class="panel__label">Réponse demandée</p>
          <p class="panel__line">Réussi · Échec · Bloqué</p>
          <p class="panel__muted">
            avec un commentaire si besoin. Le test s'arrête sur cette étape le temps de la réponse ;
            les <code>{{ VARIABLE_MARK }}</code> des étapes précédentes sont remplacées.
          </p>
        </div>
      </template>

      <!-- Nature du catalogue (V6 lot B2) -->
      <template v-if="step.kind === 'nature'">
        <template v-if="natureDef">
          <label class="panel__field">
            <span class="panel__label">{{ natureDef.subject.label }}</span>
            <textarea
              class="panel__code"
              spellcheck="false"
              rows="3"
              :placeholder="natureDef.subject.placeholder"
              :value="step.subject"
              @input="
                update((s) => {
                  if (s.kind === 'nature') s.subject = ($event.target as HTMLTextAreaElement).value;
                })
              "
            />
          </label>
          <NatureForm v-model="natureValues" :nature="natureDef" in-step />
          <p class="panel__muted">
            Les <code>{{ VARIABLE_MARK }}</code> du test et de l'environnement sont remplacées avant
            l'exécution.
          </p>
        </template>
        <p v-else class="panel__muted">
          La nature « {{ step.nature }} » n'est pas dans le catalogue de ce projet : ajoutez-la
          depuis le catalogue des étapes.
        </p>
      </template>

      <!-- Étape IHM (V6 lot C, 4.3-h) -->
      <UiStepEditor
        v-if="uiStep"
        :step="uiStep"
        :item="item"
        @change="(changed) => flows.setStep(projectId, path, changed)"
      />

      <!-- Test existant -->
      <template v-if="step.kind === 'test'">
        <label class="panel__field">
          <span class="panel__label">Test du référentiel</span>
          <select
            class="panel__select"
            :value="step.test"
            @change="
              update((s) => {
                if (s.kind === 'test') s.test = ($event.target as HTMLSelectElement).value;
              })
            "
          >
            <option value="" disabled>Choisir un test…</option>
            <option v-for="t in tests" :key="t.path" :value="t.path">{{ t.name }}</option>
          </select>
        </label>
        <p class="panel__muted">
          Joué tel quel, avec les variables du test ; ce qu'il extrait passe à la suite.
        </p>
      </template>

      <!-- Template -->
      <template v-if="step.kind === 'template'">
        <label class="panel__field">
          <span class="panel__label">Template</span>
          <select
            class="panel__select"
            :value="step.template"
            @change="
              update((s) => {
                if (s.kind === 'template') {
                  s.template = ($event.target as HTMLSelectElement).value;
                  s.values = {};
                }
              })
            "
          >
            <option value="" disabled>Choisir un template…</option>
            <option v-for="t in templateList" :key="t.path" :value="t.path">{{ t.name }}</option>
          </select>
        </label>
        <p v-if="templateList.length === 0" class="panel__muted">
          Aucun template dans ce projet : créez-en un depuis la vue d'un dossier.
        </p>
        <div v-if="templateView" class="panel__block">
          <p class="panel__label">Valeurs des paramètres</p>
          <label v-for="param in templateView.parameters" :key="param.name" class="panel__field">
            <span class="panel__line"
              ><code>{{ param.name }}</code>
              {{ param.default === "" ? "· obligatoire" : `· défaut ${param.default}` }}</span
            >
            <input
              class="panel__input"
              :placeholder="param.default"
              :value="step.values[param.name] ?? ''"
              @input="
                update((s) => {
                  if (s.kind === 'template') {
                    const value = ($event.target as HTMLInputElement).value;
                    if (value === '') delete s.values[param.name];
                    else s.values[param.name] = value;
                  }
                })
              "
            />
          </label>
        </div>
      </template>

      <!-- Enchaînement -->
      <div class="panel__block">
        <p class="panel__label">Enchaînement</p>
        <p v-if="justInserted" class="panel__muted">
          Après {{ linkedFrom }}, puis vers {{ linkedTo }}. Les liens ont été reconnectés.
        </p>
        <template v-if="step.kind === 'condition'">
          <label class="panel__row">
            <span class="panel__hint">si oui →</span>
            <select v-model="next" class="panel__select">
              <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
            </select>
          </label>
          <label class="panel__row">
            <span class="panel__hint">sinon →</span>
            <select v-model="otherwise" class="panel__select">
              <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
            </select>
          </label>
        </template>
        <label v-else-if="step.kind !== 'loop'" class="panel__row">
          <span class="panel__hint">puis →</span>
          <select v-model="next" class="panel__select">
            <option v-for="t in targets" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
        </label>
      </div>

      <label v-if="step.kind !== 'condition'" class="panel__field">
        <span class="panel__label">Si cette étape échoue</span>
        <select v-model="onFailure" class="panel__select">
          <option value="">Réglage du test</option>
          <option value="stop">Arrêter le test</option>
          <option value="continue">Continuer</option>
        </select>
      </label>

      <footer class="panel__foot">
        <BaseButton v-if="justInserted" variant="link" @click="remove"
          >Annuler l'insertion · Ctrl+Z</BaseButton
        >
        <BaseButton variant="danger" @click="remove">Supprimer l'étape</BaseButton>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.panel__definition {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.panel__verdict {
  margin: 0;
  font-size: var(--text-small);
}

.panel__verdict--ok span[aria-hidden="true"],
.panel__verdict--ok b {
  color: var(--color-success);
}

.panel__verdict--ko span[aria-hidden="true"],
.panel__verdict--ko b {
  color: var(--color-danger);
}

.panel__verdict--muted {
  color: var(--color-muted);
}

.panel__facts {
  color: var(--color-muted);
}

.panel__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.panel__tab {
  min-height: var(--control-sm);
  margin-bottom: -1px;
  padding: 0 0.5rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.panel__tab[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.panel__tab:focus-visible,
.panel__tabpanel:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.panel__tabpanel {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.panel__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.panel__kind,
.panel__label {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.panel__new {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  color: var(--color-accent-text);
  background: var(--color-accent);
}

.panel__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.panel__url {
  margin: 0;
  overflow-wrap: anywhere;
}

.panel__url code,
.panel__line code {
  font: var(--text-small) var(--font-mono);
}

.panel__block {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.panel__set {
  margin: 0;
  padding: 0;
  border: 0;
}

.panel__line {
  margin: 0;
  font-size: var(--text-small);
}

/* V5 lot B (3.4-c) : lignes de WS-Security, ✓ dans une colonne fixe. */
.panel__wsse {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.375rem;
  align-items: baseline;
}

.panel__wsse-mark {
  flex: 0 0 1rem;
  font-weight: 600;
  color: var(--color-success);
}

.panel__wsse--off {
  color: var(--color-muted);
}

.panel__warning {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-danger);
}

.panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.panel__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.panel__line--row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.panel__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

/* Côte à côte dans une rangée ; seuls, les champs gardent leur hauteur. */
.panel__row .panel__field {
  flex: 1;
}

.panel__row .panel__field--wide {
  flex: 2;
}

.panel__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.panel__hint {
  min-width: 4.5rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.panel__radio {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-small);
}

.panel__input,
.panel__select {
  flex: 1;
  min-width: 0;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-bg);
}

.panel__code {
  min-height: 9rem;
  padding: 0.5rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: var(--editor-font-size) var(--editor-font);
  color: var(--color-text);
  background-color: var(--color-bg);
  resize: vertical;
}

.panel__code--shown {
  min-height: 0;
  margin: 0;
  overflow-x: auto;
  resize: none;
}

.panel__input:focus-visible,
.panel__select:focus-visible,
.panel__code:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.panel__foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
