<script setup lang="ts">
/**
 * Page de l'utilisation d'un template dans un dossier (4.8-d) : sa barre mène au template ; on ne
 * règle que les valeurs des paramètres, avec l'origine de chacune (saisi ici, propriété d'un dossier
 * parent, valeur par défaut) ; le contenu reste celui du template, en lecture seule. Une valeur vide
 * reprend, dans l'ordre, la propriété du dossier parent puis la valeur par défaut (R17).
 */
import { computed, ref, useId, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import StatusMark from "@/components/workbench/StatusMark.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { countLabel } from "@/lib/format";
import { useTemplatesStore } from "@/stores/templates";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ParamValue, RequestStatus, TreeNode } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();

const templates = useTemplatesStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const view = computed(() => templates.instanceView(props.projectId, props.path));
const error = ref<string | null>(null);
const ids = { title: useId(), values: useId() };
const pageCrumbs = usePageCrumbs();
const crumbs = computed(() => pageCrumbs.ofFolder(props.projectId, props.path));

watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  async () => {
    try {
      await templates.instance(props.projectId, props.path);
      error.value = null;
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : String(caught);
    }
  },
  { immediate: true },
);

/** Valeurs saisies, modifiées sur place. */
const values = ref<Record<string, string>>({});
watch(
  () => view.value?.values,
  (found) => {
    values.value = Object.fromEntries((found ?? []).map((v) => [v.name, v.value]));
  },
  { immediate: true },
);

function save(): void {
  guard(() => templates.setValues(props.projectId, props.path, { ...values.value }));
}

function origin(value: ParamValue): string {
  switch (value.origin.kind) {
    case "here":
      return "saisi ici";
    case "property":
      return `propriété de ${value.origin.folder}`;
    case "default":
      return "valeur par défaut";
    case "missing":
      return "obligatoire, sans valeur";
  }
}

/** Résultat d'une requête du contenu à sa dernière exécution. */
function statusOf(node: TreeNode): RequestStatus | null {
  return workbench.statuses[props.projectId]?.[node.path] ?? null;
}

function flat(nodes: TreeNode[], depth = 0): { node: TreeNode; depth: number }[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...(node.kind === "folder" ? flat(node.children, depth + 1) : []),
  ]);
}
</script>

<template>
  <section v-if="view" class="page instance" :aria-labelledby="ids.title">
    <PageBar :title-id="ids.title" :title="view.name" :crumbs="crumbs">
      <template #facts>
        <BarFact
          v-if="view.template"
          class="instance__template"
          :text="`◇ Template ${view.template.name}`"
          action="Ouvrir le template"
          @open="workbench.openFolder(projectId, view.templatePath)"
        />
        <BarFact v-if="view.template" :text="countLabel(view.template.tests, 'test', 'tests')" />
      </template>
      <template #main>
        <BaseButton variant="primary" @click="guard(() => workbench.runFolder(projectId, path))"
          >▶ Exécuter</BaseButton
        >
      </template>
    </PageBar>
    <div class="page__body">
      <p v-if="!view.template" class="page__error" role="alert">
        Le template {{ view.templatePath }} n'existe plus.
      </p>
      <template v-if="view.values.length > 0">
        <h3 :id="ids.values" class="page__part">
          Valeurs des paramètres <span class="page__count">{{ view.values.length }}</span>
          <HelpButton label="Aide sur les valeurs">
            <p>
              Une valeur vide reprend, dans l'ordre, la propriété du dossier parent, puis la valeur
              par défaut du template.
            </p>
          </HelpButton>
        </h3>
        <div class="page__card">
          <table class="page__table instance__values" :aria-labelledby="ids.values">
            <thead>
              <tr>
                <th scope="col">Paramètre</th>
                <th scope="col">Valeur</th>
                <th scope="col">Origine</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="value in view.values" :key="value.name">
                <th scope="row">
                  <code>{{ value.name }}</code>
                </th>
                <td>
                  <input
                    v-model="values[value.name]"
                    class="instance__input"
                    :aria-label="`Valeur de ${value.name}`"
                    :placeholder="value.effective"
                    @change="save"
                  />
                </td>
                <td :class="{ instance__missing: value.origin.kind === 'missing' }">
                  {{ origin(value) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-if="view.content.length > 0" class="page__card">
        <table class="page__table" aria-label="Contenu du template">
          <thead>
            <tr>
              <th scope="col">Contenu du template (lecture seule)</th>
              <th scope="col">Résultat</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="{ node, depth } in flat(view.content)" :key="node.path">
              <td :style="{ paddingLeft: `${1 + depth * 1.25}rem` }">
                <span v-if="node.kind === 'request'" class="instance__method">{{
                  node.method
                }}</span>
                {{ node.name }}
              </td>
              <td><StatusMark :status="statusOf(node)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
  <p v-else-if="error" class="page__error" role="alert">{{ error }}</p>
  <p v-else class="page__muted">Chargement…</p>
</template>

<style scoped>
.instance__template {
  color: var(--color-family-files-text);
}

.instance__input {
  width: 100%;
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.instance__missing {
  color: var(--color-danger);
}

.instance__method {
  margin-right: 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-muted);
}
</style>
