<script setup lang="ts">
/**
 * Fenêtres des liens entre tests et exigences (V7 lot B2) :
 * - « Nouveau test » depuis une exigence ou un critère (6.2-b quinquies) : nom proposé, critères
 *   cochés, dossier et version métier repris de l'exigence, première étape sur un endpoint ;
 * - « Lier un test » : un test existant du projet, l'exigence entière ou des critères ;
 * - « Importer (CSV) » (6.2-a) : ce que donnerait le fichier, ligne par ligne, avant d'écrire.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import { IpcError } from "@/lib/ipc";
import { folderLabel } from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore, type RequirementDialog } from "@/stores/requirements";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TreeNode } from "@/types/ipc";

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const workbench = useWorkbenchStore();
const uid = useId();

type Own = Extract<RequirementDialog, { kind: "newTest" | "linkTest" | "import" }>;
const dialog = computed<Own | null>(() => {
  const d = requirements.dialog;
  return d !== null && (d.kind === "newTest" || d.kind === "linkTest" || d.kind === "import")
    ? d
    : null;
});

const name = ref("");
const criteria = ref<string[]>([]);
const folder = ref("");
/** Endpoint de la première étape ; `""` : étape vide. */
const endpoint = ref("");
const test = ref<string | null>(null);
const importProduct = ref("");
const importSince = ref("");
const importFolder = ref("");
const busy = ref(false);
const error = ref<string | null>(null);

const linkDetail = computed(() => {
  const d = dialog.value;
  return d?.kind === "linkTest" ? requirements.detail(d.projectId, d.id) : null;
});

/** Critères de la fenêtre : ceux de la proposition, ou de l'exigence à lier. */
const criteriaList = computed(() => {
  const d = dialog.value;
  if (d?.kind === "newTest") return d.proposal.criteria;
  return (linkDetail.value?.criteria ?? []).map((c) => ({ ...c }));
});

function testsOf(nodes: TreeNode[], out: ChoiceItem[]): void {
  for (const node of nodes) {
    if (node.kind !== "folder") continue;
    if (node.test) {
      const parent = node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/")) : "";
      out.push({
        id: node.path,
        label: node.name,
        prefix: parent === "" ? undefined : `${parent.split("/").join(" / ")} / `,
      });
    }
    testsOf(node.children, out);
  }
}

/** « Lier un test » : les tests du projet qui ne couvrent pas déjà l'exigence. */
const testChoices = computed<ChoiceItem[]>(() => {
  const d = dialog.value;
  if (d?.kind !== "linkTest") return [];
  const out: ChoiceItem[] = [];
  testsOf(workbench.trees[d.projectId]?.tests ?? [], out);
  const linked = new Set(linkDetail.value?.tests.map((t) => t.path));
  return out.filter((c) => !linked.has(c.id));
});

const products = computed(() => {
  const d = dialog.value;
  return d?.kind === "import" ? recette.products(d.projectId) : [];
});
const importVersions = computed(
  () => products.value.find((p) => p.id === importProduct.value)?.versions ?? [],
);

watch(
  dialog,
  (d) => {
    error.value = null;
    busy.value = false;
    if (d?.kind === "newTest") {
      name.value = d.proposal.name;
      criteria.value = [...d.proposal.checked];
      folder.value = d.proposal.folder;
      endpoint.value = d.proposal.endpoints[0] ?? "";
    } else if (d?.kind === "linkTest") {
      criteria.value = [];
      test.value = null;
      if (!workbench.trees[d.projectId])
        void workbench.loadProject(d.projectId).catch(() => undefined);
    } else if (d?.kind === "import") {
      importProduct.value = d.product;
      importSince.value = d.since;
      importFolder.value = d.folder;
    }
  },
  { immediate: true },
);

const title = computed(() => {
  const d = dialog.value;
  if (d?.kind === "newTest") return "Nouveau test";
  if (d?.kind === "linkTest") return `Lier un test à ${d.id}`;
  if (d?.kind === "import") return `Importer ${d.preview.file}`;
  return "";
});

const linkedTo = computed(() => {
  const d = dialog.value;
  if (d?.kind !== "newTest") return "";
  return criteria.value.length === 0
    ? d.proposal.requirement
    : `${d.proposal.requirement} · ${[...criteria.value].sort((a, b) => a.localeCompare(b)).join(", ")}`;
});

const folderOptions = computed(() => {
  const d = dialog.value;
  if (d?.kind !== "newTest") return [];
  return ["", ...d.proposal.folders];
});

function testsLabel(n: number): string {
  return n === 0 ? "aucun test" : `${String(n)} test${n > 1 ? "s" : ""}`;
}

function close(): void {
  requirements.dialog = null;
}

async function reread(): Promise<void> {
  try {
    error.value = null;
    await requirements.previewImport(importProduct.value, importSince.value, importFolder.value);
  } catch (caught) {
    error.value =
      caught instanceof IpcError || caught instanceof Error ? caught.message : String(caught);
  }
}

function onProduct(): void {
  importSince.value = importVersions.value[0]?.id ?? "";
  void reread();
}

async function submit(): Promise<void> {
  const d = dialog.value;
  if (!d || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    if (d.kind === "newTest") {
      await requirements.createTest(d.projectId, d.proposal.requirement, {
        name: name.value.trim(),
        folder: folder.value,
        criteria: [...criteria.value].sort((a, b) => a.localeCompare(b)),
        endpoint: endpoint.value === "" ? null : endpoint.value,
      });
    } else if (d.kind === "linkTest") {
      if (test.value === null) {
        error.value = "Choisissez un test.";
        return;
      }
      await requirements.link(
        d.projectId,
        test.value,
        d.id,
        [...criteria.value].sort((a, b) => a.localeCompare(b)),
      );
      requirements.dialog = null;
    } else {
      await requirements.runImport();
    }
  } catch (caught) {
    error.value =
      caught instanceof IpcError || caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}

const submitLabel = computed(() => {
  const d = dialog.value;
  if (d?.kind === "newTest") return "Créer et ouvrir";
  if (d?.kind === "linkTest") return "Lier";
  if (d?.kind === "import") {
    const n = d.preview.ready;
    return `Importer ${String(n)} exigence${n > 1 ? "s" : ""}`;
  }
  return "";
});

const refused = computed(() =>
  dialog.value?.kind === "import" ? dialog.value.preview.rows.filter((r) => r.problem) : [],
);
</script>

<template>
  <BaseDialog :open="dialog !== null" :title="title" @close="close">
    <form id="requirement-link-dialog" class="lnk" novalidate @submit.prevent="submit">
      <template v-if="dialog?.kind === 'newTest'">
        <p class="lnk__sub">
          Pour <span class="lnk__id">{{ dialog.proposal.requirement }}</span> ·
          {{ dialog.proposal.title }}
        </p>
        <div class="lnk__field">
          <label :for="`${uid}-name`">Nom du test</label>
          <input :id="`${uid}-name`" v-model="name" type="text" required />
          <span class="lnk__hint">Proposé d'après le critère.</span>
        </div>
        <fieldset v-if="criteriaList.length > 0" class="lnk__group">
          <legend>Couvre les critères</legend>
          <label v-for="c in criteriaList" :key="c.id" class="lnk__check">
            <input v-model="criteria" type="checkbox" :value="c.id" />
            <span class="lnk__id">{{ c.id }}</span>
            <span class="lnk__text">{{ c.text }}</span>
            <span class="lnk__count">{{ testsLabel(c.tests) }}</span>
          </label>
          <span class="lnk__hint">Aucun coché : le test couvre l'exigence entière.</span>
        </fieldset>
        <div class="lnk__field">
          <label :for="`${uid}-folder`">Dossier du test</label>
          <select :id="`${uid}-folder`" v-model="folder">
            <option v-for="f in folderOptions" :key="f" :value="f">
              {{ f === "" ? "Référentiel de tests (racine)" : f.split("/").join(" / ") }}
            </option>
          </select>
          <span
            v-if="dialog.proposal.folderTests > 0 && folder === dialog.proposal.folder"
            class="lnk__hint"
          >
            Proposé : {{ testsLabel(dialog.proposal.folderTests) }} de l'exigence y
            {{ dialog.proposal.folderTests > 1 ? "sont rangés" : "est rangé" }}.
          </span>
        </div>
        <div v-if="dialog.proposal.versionNumber" class="lnk__field">
          <span class="lnk__label">Version métier</span>
          <span>
            {{ dialog.proposal.versionNumber }}
            <span class="lnk__hint">· celle de l'exigence</span>
          </span>
        </div>
        <fieldset class="lnk__group">
          <legend>Première étape</legend>
          <label v-for="e in dialog.proposal.endpoints" :key="e" class="lnk__check">
            <input v-model="endpoint" type="radio" :value="e" />
            <span class="lnk__mono">{{ e }}</span>
            <span class="lnk__hint">endpoint concerné</span>
          </label>
          <label class="lnk__check">
            <input v-model="endpoint" type="radio" value="" />
            <span>Aucune, test vide</span>
          </label>
        </fieldset>
        <p class="lnk__hint">Le test s'ouvre, déjà lié à {{ linkedTo }}.</p>
      </template>

      <template v-else-if="dialog?.kind === 'linkTest'">
        <ChoiceList v-model="test" :items="testChoices" label="Test" />
        <p v-if="testChoices.length === 0" class="lnk__hint">
          Tous les tests du projet couvrent déjà cette exigence, ou le projet n'a pas de test.
        </p>
        <fieldset v-if="criteriaList.length > 0" class="lnk__group">
          <legend>Critères couverts</legend>
          <label v-for="c in criteriaList" :key="c.id" class="lnk__check">
            <input v-model="criteria" type="checkbox" :value="c.id" />
            <span class="lnk__id">{{ c.id }}</span>
            <span class="lnk__text">{{ c.text }}</span>
          </label>
          <span class="lnk__hint">Aucun coché : le test couvre l'exigence entière.</span>
        </fieldset>
      </template>

      <template v-else-if="dialog?.kind === 'import'">
        <div class="lnk__row">
          <div class="lnk__field">
            <label :for="`${uid}-product`">Produit</label>
            <select :id="`${uid}-product`" v-model="importProduct" @change="onProduct">
              <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </div>
          <div class="lnk__field">
            <label :for="`${uid}-since`">Créées en</label>
            <select :id="`${uid}-since`" v-model="importSince" @change="reread">
              <option v-for="v in importVersions" :key="v.id" :value="v.id">
                {{ v.number }}
              </option>
            </select>
            <span class="lnk__hint">sauf colonne « Création »</span>
          </div>
          <div class="lnk__field">
            <span class="lnk__label">Dans</span>
            <span>{{ folderLabel(importFolder) }}</span>
          </div>
        </div>
        <p class="lnk__hint">
          Colonnes reconnues : {{ dialog.preview.columns.join(", ") }}
          <template v-if="dialog.preview.ignored.length > 0">
            · ignorées : {{ dialog.preview.ignored.join(", ") }}
          </template>
        </p>
        <table class="lnk__table">
          <thead>
            <tr>
              <th scope="col">Ligne</th>
              <th scope="col">ID</th>
              <th scope="col">Exigence</th>
              <th scope="col">Dossier</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in dialog.preview.rows"
              :key="row.line"
              :class="{ lnk__refused: row.problem !== null }"
            >
              <td class="lnk__mono">{{ row.line }}</td>
              <td class="lnk__mono">{{ row.id || "—" }}</td>
              <td>
                {{ row.title }}
                <span v-if="row.problem" class="lnk__problem">✕ {{ row.problem }}</span>
              </td>
              <td>{{ row.problem ? "" : folderLabel(row.folder) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="refused.length > 0" class="lnk__hint">
          {{ refused.length }} ligne{{ refused.length > 1 ? "s" : "" }} ignorée{{
            refused.length > 1 ? "s" : ""
          }}
          ; « Annuler » retire ce qui est importé.
        </p>
      </template>
      <p v-if="error" class="lnk__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton
        variant="primary"
        type="submit"
        form="requirement-link-dialog"
        :disabled="
          busy ||
          (dialog?.kind === 'import' && dialog.preview.ready === 0) ||
          (dialog?.kind === 'newTest' && name.trim() === '')
        "
      >
        {{ submitLabel }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.lnk {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 28rem;
  max-width: 40rem;
}

.lnk__sub {
  margin: 0;
  color: var(--color-muted);
}

.lnk__id,
.lnk__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.lnk__id {
  color: var(--color-muted);
}

.lnk__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.lnk__field label,
.lnk__label,
.lnk__group legend {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.lnk__group {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.lnk__group legend {
  margin-bottom: 0.25rem;
  padding: 0;
}

.lnk__check {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.lnk__text {
  flex: 1;
}

.lnk__count,
.lnk__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.lnk__hint {
  margin: 0;
}

.lnk__row {
  display: flex;
  gap: 1rem;
}

.lnk__table {
  width: 100%;
  border-collapse: collapse;
}

.lnk__table th {
  padding: 0.25rem 0.5rem;
  text-align: left;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
  border-bottom: 1px solid var(--color-border);
}

.lnk__table td {
  padding: 0.25rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.lnk__refused td {
  color: var(--color-muted);
}

.lnk__problem {
  display: block;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.lnk__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
