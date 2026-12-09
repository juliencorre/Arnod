<script setup lang="ts">
/**
 * Fenêtres des exigences (V7 lot B1), ouvertes depuis un menu ⋯ :
 * - « Déplacer vers… » une exigence ou un dossier (6.2-a bis, 6.2-b bis) ;
 * - « Supprimer le dossier… » : où ranger ses exigences, le parent par défaut (6.2-a bis) ;
 * - « Terminer… » : la dernière version où elle s'applique (6.2-b bis) ;
 * - « Supprimer » une exigence couverte (6.2-b quater) : la terminer est recommandé.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import { IpcError } from "@/lib/ipc";
import { folderLabel, folderName, parentFolder, versionNumber, within } from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore, type RequirementDialog } from "@/stores/requirements";

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const untilId = useId();

/** Fenêtres de ce composant ; les autres (lot B2) sont dans `RequirementLinkDialogs`. */
type Own = Extract<
  RequirementDialog,
  { kind: "moveRequirement" | "moveFolder" | "deleteFolder" | "terminate" | "delete" }
>;
const dialog = computed<Own | null>(() => {
  const d = requirements.dialog;
  return d === null || d.kind === "newTest" || d.kind === "linkTest" || d.kind === "import"
    ? null
    : d;
});
const target = ref<string | null>(null);
const until = ref("");
const choice = ref<"terminate" | "delete">("terminate");
const busy = ref(false);
const error = ref<string | null>(null);

const projectId = computed(() => dialog.value?.projectId ?? "");
const requirementId = computed(() =>
  dialog.value && "id" in dialog.value ? dialog.value.id : null,
);
const detail = computed(() =>
  requirementId.value === null ? null : requirements.detail(projectId.value, requirementId.value),
);
const product = computed(() => {
  const id = detail.value?.requirement.product;
  return recette.products(projectId.value).find((p) => p.id === id) ?? null;
});
const endVersions = computed(() => {
  const list = product.value?.versions ?? [];
  const since = list.findIndex((v) => v.id === detail.value?.requirement.since);
  return since < 0 ? list : list.slice(since);
});

/** Dossiers proposés : jamais le dossier déplacé ou supprimé, ni ses sous-dossiers. */
const choices = computed<ChoiceItem[]>(() => {
  const d = dialog.value;
  if (!d) return [];
  const excluded = d.kind === "moveFolder" || d.kind === "deleteFolder" ? d.folder : null;
  const folders = ["", ...requirements.folders(d.projectId)].filter(
    (f) => excluded === null || (f !== excluded && !(f !== "" && within(f, excluded))),
  );
  return folders.map((f) => ({
    id: f === "" ? "/" : f,
    label: f === "" ? "Exigences (racine)" : folderLabel(f),
  }));
});

watch(
  dialog,
  (d) => {
    error.value = null;
    busy.value = false;
    if (!d) return;
    if (d.kind === "moveRequirement") {
      const folder = requirements.row(d.projectId, d.id)?.folder ?? "";
      target.value = folder === "" ? "/" : folder;
    } else if (d.kind === "moveFolder" || d.kind === "deleteFolder") {
      const parent = parentFolder(d.folder);
      target.value = parent === "" ? "/" : parent;
    } else {
      choice.value = "terminate";
      until.value = detail.value?.suggestedEnd ?? endVersions.value.at(-1)?.id ?? "";
      if (!(d.projectId in recette.lists)) void recette.load(d.projectId).catch(() => undefined);
    }
  },
  { immediate: true },
);

const title = computed(() => {
  const d = dialog.value;
  if (!d) return "";
  switch (d.kind) {
    case "moveRequirement":
      return `Déplacer ${d.id}`;
    case "moveFolder":
      return `Déplacer le dossier « ${folderName(d.folder)} »`;
    case "deleteFolder":
      return `Supprimer le dossier « ${folderName(d.folder)} » ?`;
    case "terminate":
      return `Terminer ${d.id}`;
    case "delete":
      return `Supprimer ${d.id} ?`;
  }
  return "";
});

const untilNumber = computed(() => versionNumber(product.value, until.value));

function close(): void {
  requirements.dialog = null;
}

async function submit(): Promise<void> {
  const d = dialog.value;
  if (!d || busy.value) return;
  busy.value = true;
  error.value = null;
  const folder = target.value === "/" || target.value === null ? "" : target.value;
  try {
    if (d.kind === "moveRequirement") await requirements.move(d.projectId, d.id, folder);
    else if (d.kind === "moveFolder") await requirements.moveFolder(d.projectId, d.folder, folder);
    else if (d.kind === "deleteFolder")
      await requirements.removeFolder(d.projectId, d.folder, folder);
    else if (d.kind === "terminate" || choice.value === "terminate")
      await requirements.terminate(d.projectId, d.id, until.value);
    else await requirements.remove(d.projectId, d.id);
  } catch (caught) {
    error.value =
      caught instanceof IpcError || caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}

const submitLabel = computed(() => {
  const d = dialog.value;
  if (!d) return "";
  if (d.kind === "moveRequirement" || d.kind === "moveFolder") return "Déplacer";
  if (d.kind === "deleteFolder") return "Supprimer le dossier";
  if (d.kind === "terminate" || choice.value === "terminate")
    return `Terminer en ${untilNumber.value}`;
  return "Supprimer définitivement";
});

const usage = computed(() => {
  const n = detail.value?.tests.length ?? 0;
  return `couverte par ${String(n)} test${n > 1 ? "s" : ""}`;
});
</script>

<template>
  <BaseDialog :open="dialog !== null" :title="title" @close="close">
    <form id="requirement-dialog" class="reqdlg" novalidate @submit.prevent="submit">
      <template v-if="dialog?.kind === 'moveRequirement' || dialog?.kind === 'moveFolder'">
        <ChoiceList v-model="target" :items="choices" label="Ranger dans" />
      </template>
      <template v-else-if="dialog?.kind === 'deleteFolder'">
        <p class="reqdlg__text">
          Ses exigences, sous-dossiers compris, sont rangées dans le dossier choisi : supprimer un
          dossier ne supprime jamais d'exigence.
        </p>
        <ChoiceList v-model="target" :items="choices" label="Ranger ses exigences dans" />
      </template>
      <template v-else-if="dialog?.kind === 'terminate' || dialog?.kind === 'delete'">
        <p v-if="dialog.kind === 'delete'" class="reqdlg__text">
          « {{ detail?.requirement.title }} » est {{ usage }}. La supprimer retirerait ces liens et
          fausserait les comptes rendus déjà produits.
        </p>
        <fieldset v-if="dialog.kind === 'delete'" class="reqdlg__choices">
          <legend>Que faire de {{ dialog.id }}</legend>
          <label class="reqdlg__option">
            <input v-model="choice" type="radio" value="terminate" />
            <span>
              <strong>Terminer en {{ untilNumber }} à la place</strong>
              <span class="reqdlg__hint">
                Recommandé. Elle reste dans l'historique et les comptes rendus ; après
                {{ untilNumber }}, elle ne compte plus dans la couverture.
              </span>
            </span>
          </label>
          <label class="reqdlg__option">
            <input v-model="choice" type="radio" value="delete" />
            <span>
              <strong>Supprimer définitivement</strong>
              <span class="reqdlg__hint">
                Le fichier {{ detail?.file }} et les liens des tests sont supprimés ; « Annuler »
                les remet.
              </span>
            </span>
          </label>
        </fieldset>
        <div v-if="dialog.kind === 'terminate' || choice === 'terminate'" class="reqdlg__field">
          <label :for="untilId">Dernière version où elle s'applique</label>
          <select :id="untilId" v-model="until">
            <option v-for="v in endVersions" :key="v.id" :value="v.id">{{ v.number }}</option>
          </select>
        </div>
      </template>
      <p v-if="error" class="reqdlg__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton
        :variant="dialog?.kind === 'delete' && choice === 'delete' ? 'danger' : 'primary'"
        type="submit"
        form="requirement-dialog"
        :disabled="busy"
      >
        {{ submitLabel }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.reqdlg {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 24rem;
  max-width: 32rem;
}

.reqdlg__text {
  margin: 0;
}

.reqdlg__choices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.reqdlg__choices legend {
  margin-bottom: 0.25rem;
  padding: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqdlg__option {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}

.reqdlg__option > span {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.reqdlg__option strong {
  font-weight: 600;
}

.reqdlg__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqdlg__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.reqdlg__field label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqdlg__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
