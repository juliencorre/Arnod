<script setup lang="ts">
/**
 * Page d'un template (4.8-c) : ses paramètres (valeur par défaut, obligatoire, description), son
 * contenu et toutes ses utilisations, avec leur dernière exécution. « Utiliser dans un dossier… »
 * crée une utilisation dans le référentiel (4.8-d) ; « Copier vers… », sous « ⋯ », est l'équivalent
 * au clavier du glisser vers un référentiel. Le cœur range et écrit (R16, R17).
 */
import { computed, ref, useId, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import TabRow from "@/components/ui/TabRow.vue";
import type { RowTab } from "@/components/ui/tabs";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { useTemplatesStore } from "@/stores/templates";
import { useTransferStore } from "@/stores/transfer";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TemplateParam, TreeNode } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();

const templates = useTemplatesStore();
const workbench = useWorkbenchStore();
const transfer = useTransferStore();

/** Équivalent au clavier du glisser d'un template vers un référentiel (ce projet ou un autre). */
function copyTo(): void {
  const current = view.value;
  if (!current) return;
  transfer.openFolderDialog({
    projectId: props.projectId,
    path: props.path,
    name: current.name,
    template: true,
  });
}
const guard = useGuard();
const view = computed(() => templates.view(props.projectId, props.path));
const error = ref<string | null>(null);
const tab = ref<"params" | "content" | "uses">("params");
const ids = { title: useId(), panel: useId(), folder: useId(), name: useId() };
const menu: MenuItem[] = [{ id: "copy", label: "Copier vers…" }];

/** Où il est rangé dans la section « Templates », qui n'a pas de page à elle. */
const crumbs = computed<PageCrumb[]>(() => [
  { label: "Templates" },
  ...(view.value?.category ?? "")
    .split("/")
    .filter((name) => name !== "")
    .map((label) => ({ label })),
]);

const summary = computed(() => {
  const v = view.value;
  if (!v) return "";
  return [
    ...(v.folders > 0 ? [countLabel(v.folders, "dossier", "dossiers")] : []),
    countLabel(v.tests, "test", "tests"),
    countLabel(v.assertions, "assertion", "assertions"),
  ].join(" · ");
});

watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  async () => {
    try {
      await templates.read(props.projectId, props.path);
      error.value = null;
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : String(caught);
    }
  },
  { immediate: true },
);

/** Paramètres modifiés sur place. */
const params = ref<TemplateParam[]>([]);
watch(
  () => view.value?.parameters,
  (found) => {
    params.value = (found ?? []).map((p) => ({ ...p }));
  },
  { immediate: true },
);

const tabs = computed<RowTab<"params" | "content" | "uses">[]>(() => [
  { id: "params", label: "Paramètres", count: params.value.length },
  { id: "content", label: "Contenu" },
  { id: "uses", label: "Utilisations", count: view.value?.uses.length ?? 0 },
]);

function save(): void {
  const clean = params.value.filter((p) => p.name.trim() !== "");
  guard(() => templates.saveParams(props.projectId, props.path, clean));
}

function addParam(): void {
  params.value.push({
    name: `param${String(params.value.length + 1)}`,
    default: "",
    description: "",
  });
  save();
}

function removeParam(name: string): void {
  params.value = params.value.filter((p) => p.name !== name);
  save();
}

function valuesText(values: Record<string, string>): string {
  const given = Object.entries(values).map(([name, value]) => `${name}=${value}`);
  return given.join(" · ") || "valeurs par défaut";
}

/** Dernière exécution d'une utilisation : sa ligne dans le run montré. */
function lastRun(path: string): { text: string; tone: string } {
  const item = workbench.runs[props.projectId]?.items.find((i) => i.path === path);
  if (!item) return { text: "—", tone: "none" };
  const detail = item.detail === null ? "" : ` · ${item.detail}`;
  return item.status === "passed"
    ? { text: `✓ Réussi${detail}`, tone: "ok" }
    : item.status === "failed" || item.status === "error"
      ? { text: `✕ Échec${detail}`, tone: "ko" }
      : { text: "—", tone: "none" };
}

function openNode(node: TreeNode): void {
  if (node.kind === "request") void workbench.openRequest(props.projectId, node.path);
}

function flat(nodes: TreeNode[], depth = 0): { node: TreeNode; depth: number }[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...(node.kind === "folder" ? flat(node.children, depth + 1) : []),
  ]);
}

// --- « Utiliser dans un dossier… » (4.8-d) -------------------------------------------------

const using = ref(false);
const folder = ref("");
const useName = ref("");
const useError = ref<string | null>(null);
const folders = computed(() => {
  const out: string[] = [""];
  const walk = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.kind !== "folder" || node.test || node.template !== null) continue;
      out.push(node.path);
      walk(node.children);
    }
  };
  walk(workbench.trees[props.projectId]?.tests ?? []);
  return out;
});

function startUse(): void {
  using.value = true;
  useName.value = view.value?.name ?? "";
  folder.value = "";
  useError.value = null;
}

async function submitUse(): Promise<void> {
  try {
    await templates.use(props.projectId, props.path, folder.value, useName.value.trim());
    using.value = false;
  } catch (caught) {
    useError.value = caught instanceof Error ? caught.message : String(caught);
  }
}
</script>

<template>
  <section v-if="view" class="page template" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      :title="view.name"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions sur le template ${view.name}`"
      @menu="copyTo"
    >
      <template #facts><BarFact :text="summary" /></template>
      <template #main>
        <BaseButton variant="primary" @click="startUse">Utiliser dans un dossier…</BaseButton>
      </template>
    </PageBar>
    <TabRow v-model="tab" page label="Template" :tabs="tabs" :panel="ids.panel" />

    <div :id="ids.panel" role="tabpanel" class="page__body">
      <template v-if="tab === 'params'">
        <div v-if="params.length > 0" class="page__card">
          <table class="page__table template__params" aria-label="Paramètres du template">
            <thead>
              <tr>
                <th scope="col">Paramètre</th>
                <th scope="col">Défaut</th>
                <th scope="col">Obligatoire</th>
                <th scope="col">Description</th>
                <th scope="col"><span class="visually-hidden">Retirer</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="param in params" :key="param.name">
                <td>
                  <input
                    v-model="param.name"
                    class="template__input template__input--code"
                    :aria-label="`Nom du paramètre ${param.name}`"
                    @change="save"
                  />
                </td>
                <td>
                  <input
                    v-model="param.default"
                    class="template__input template__input--code"
                    :aria-label="`Valeur par défaut de ${param.name}`"
                    @change="save"
                  />
                </td>
                <td>{{ param.default.trim() === "" ? "oui" : "non" }}</td>
                <td>
                  <input
                    v-model="param.description"
                    class="template__input"
                    :aria-label="`Description de ${param.name}`"
                    @change="save"
                  />
                </td>
                <td>
                  <RowRemoveButton
                    :label="`Retirer le paramètre ${param.name}`"
                    @click="removeParam(param.name)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="template__add">
          <BaseButton @click="addParam">+ Paramètre</BaseButton>
          <HelpButton label="Aide sur les paramètres">
            <p>
              Sans valeur par défaut, un paramètre est obligatoire : chaque utilisation lui donne
              une valeur, ou la reprend d'une propriété de ses dossiers parents.
            </p>
          </HelpButton>
        </div>
      </template>

      <template v-else-if="tab === 'content'">
        <div class="page__card">
          <table class="page__table" aria-label="Contenu du template">
            <thead class="visually-hidden">
              <tr>
                <th scope="col">Requête ou dossier</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="{ node, depth } in flat(view.content)" :key="node.path">
                <td :style="{ paddingLeft: `${1 + depth * 1.25}rem` }">
                  <template v-if="node.kind === 'request'">
                    <span class="template__method">{{ node.method }}</span>
                    <button type="button" class="template__link" @click="openNode(node)">
                      {{ node.name }}
                    </button>
                  </template>
                  <span v-else class="template__folder">{{ node.name }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="view.uses.length > 0" class="page__muted">
          Une modification vaut pour ses
          {{ countLabel(view.uses.length, "utilisation", "utilisations") }}, dès la prochaine
          exécution.
        </p>
      </template>

      <template v-else>
        <p v-if="view.uses.length === 0" class="page__muted">Pas encore utilisé.</p>
        <div v-else class="page__card">
          <table class="page__table" aria-label="Utilisations du template">
            <thead>
              <tr>
                <th scope="col">Utilisé dans</th>
                <th scope="col">Valeurs</th>
                <th scope="col">Dernière exécution</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="use in view.uses" :key="use.path">
                <td>
                  <button
                    type="button"
                    class="template__link"
                    @click="workbench.openFolder(projectId, use.path)"
                  >
                    {{ use.path }}
                  </button>
                </td>
                <td>{{ valuesText(use.values) }}</td>
                <td :class="`template__result--${lastRun(use.path).tone}`">
                  {{ lastRun(use.path).text }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <BaseDialog :open="using" title="Utiliser le template" @close="using = false">
      <form class="template__form" novalidate @submit.prevent="submitUse">
        <label :for="ids.folder">Dans le dossier</label>
        <select :id="ids.folder" v-model="folder" class="template__input">
          <option v-for="f in folders" :key="f" :value="f">
            {{ f === "" ? "Référentiel de tests" : f }}
          </option>
        </select>
        <label :for="ids.name">Nom de l'utilisation</label>
        <input :id="ids.name" v-model="useName" class="template__input" autocomplete="off" />
        <p class="page__muted">
          On ne règle que les valeurs des paramètres ; le contenu reste celui du template.
        </p>
        <p v-if="useError" class="page__error" role="alert">{{ useError }}</p>
        <div class="template__actions">
          <BaseButton @click="using = false">Annuler</BaseButton>
          <BaseButton variant="primary" type="submit" :disabled="useName.trim() === ''"
            >Utiliser</BaseButton
          >
        </div>
      </form>
    </BaseDialog>
  </section>
  <p v-else-if="error" class="page__error" role="alert">{{ error }}</p>
  <p v-else class="page__muted">Chargement…</p>
</template>

<style scoped>
.template__input {
  width: 100%;
}

.template__input--code {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.template__add {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.template__method {
  margin-right: 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-muted);
}

.template__folder {
  font-weight: 600;
}

.template__link {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  text-align: left;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.template__link:hover {
  text-decoration: underline;
}

.template__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.template__result--ok {
  color: var(--color-success);
}

.template__result--ko {
  color: var(--color-danger);
}

.template__result--none {
  color: var(--color-muted);
}

.template__form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.template__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
