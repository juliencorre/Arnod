<script setup lang="ts">
/**
 * « Copier ou déplacer vers… » d'un dossier, d'un test ou d'un template : l'équivalent au clavier
 * du glisser-déposer (glisser déplace, Ctrl+glisser copie). Le projet (ce projet ou un autre
 * projet ouvert), puis la place : la racine du référentiel, un dossier, ou « Templates » (le test
 * en devient un template). Le cœur décide et signale ce qui manque ; « Annuler » de la
 * notification remet tout.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { useCatalogStore } from "@/stores/catalog";
import { useTransferStore } from "@/stores/transfer";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TransferMode, TreeNode } from "@/types/ipc";

/** Place « Templates » dans la liste des places. */
const TEMPLATES = "\u0000templates";

const transfer = useTransferStore();
const workbench = useWorkbenchStore();
const catalog = useCatalogStore();
const ids = { project: useId(), place: useId() };

const source = computed(() => transfer.folderDialog);
const project = ref("");
const place = ref("");
const error = ref<string | null>(null);
const busy = ref(false);

/** Projets ouverts dans la fenêtre, celui de l'élément en tête. */
const projects = computed(() => {
  const open = Object.keys(workbench.trees);
  const first = source.value?.projectId;
  return [...open.filter((id) => id === first), ...open.filter((id) => id !== first)].map((id) => ({
    id,
    name: catalog.projectById(id)?.name ?? id,
  }));
});

/** Dossiers où ranger : ni un test, ni une utilisation de template, ni l'élément lui-même. */
function folders(nodes: TreeNode[], out: string[]): string[] {
  for (const node of nodes) {
    if (node.kind !== "folder" || node.test || node.template !== null) continue;
    const self = source.value;
    const inside =
      self !== null &&
      project.value === self.projectId &&
      (node.path === self.path || node.path.startsWith(`${self.path}/`));
    if (inside) continue;
    out.push(node.path);
    folders(node.children, out);
  }
  return out;
}

const places = computed(() => {
  const tree = workbench.trees[project.value];
  const list = [
    { value: "", label: "Référentiel de tests (racine)" },
    ...folders(tree?.tests ?? [], []).map((path) => ({ value: path, label: path })),
  ];
  if (source.value && !source.value.template)
    list.push({ value: TEMPLATES, label: "Templates (en faire un template)" });
  return list;
});

const sameProject = computed(() => project.value === source.value?.projectId);
/** Un template ne quitte jamais sa place : ici il devient une utilisation, ailleurs une copie. */
const canMove = computed(
  () => !source.value?.template || (sameProject.value && place.value !== TEMPLATES),
);
const moveLabel = computed(() => (source.value?.template ? "Utiliser ici" : "Déplacer"));

watch(
  source,
  (current) => {
    error.value = null;
    if (!current) return;
    project.value = current.projectId;
    place.value = "";
  },
  { immediate: true },
);

watch(project, () => {
  if (!places.value.some((p) => p.value === place.value)) place.value = "";
});

async function submit(mode: TransferMode): Promise<void> {
  const current = source.value;
  if (!current || busy.value) return;
  busy.value = true;
  error.value = null;
  const toTemplates = place.value === TEMPLATES;
  try {
    await transfer.moveFolder(
      current,
      project.value,
      toTemplates ? "" : place.value,
      mode,
      toTemplates,
    );
    transfer.closeFolderDialog();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="source !== null"
    title="Copier ou déplacer vers…"
    :description="`« ${source?.name ?? ''} » : choisissez le projet, puis la place.`"
    @close="transfer.closeFolderDialog()"
  >
    <form class="folder-transfer" novalidate @submit.prevent="submit(canMove ? 'move' : 'copy')">
      <label :for="ids.project" class="folder-transfer__label">Projet</label>
      <select :id="ids.project" v-model="project" class="folder-transfer__select">
        <option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
      <label :for="ids.place" class="folder-transfer__label">Vers</label>
      <select :id="ids.place" v-model="place" class="folder-transfer__select">
        <option v-for="item in places" :key="item.value" :value="item.value">
          {{ item.label }}
        </option>
      </select>
      <p v-if="error" class="folder-transfer__error" role="alert">{{ error }}</p>
      <div class="folder-transfer__actions">
        <BaseButton @click="transfer.closeFolderDialog()">Annuler</BaseButton>
        <BaseButton
          :variant="canMove ? 'secondary' : 'primary'"
          :disabled="busy"
          @click="submit('copy')"
          >Copier</BaseButton
        >
        <BaseButton v-if="canMove" variant="primary" type="submit" :disabled="busy">{{
          moveLabel
        }}</BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.folder-transfer {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  width: min(28rem, 80vw);
}

/* Libellé d'un champ : texte secondaire, petite taille (composant Field). */
.folder-transfer__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.folder-transfer__select {
  min-height: var(--control-md);
}

.folder-transfer__error {
  margin: 0;
  color: var(--color-danger);
}

.folder-transfer__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
