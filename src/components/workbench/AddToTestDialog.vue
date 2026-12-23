<script setup lang="ts">
/**
 * Fenêtres d'« Ajouter à un test ▸ » (docs/plan-creer-en-glissant.md, CG6 ; écran 3.2-c) :
 * « Nouveau test » demande son nom et son dossier, proposés par le cœur d'après l'opération ;
 * « Ajouter à un test » cherche parmi tous les tests du projet, ceux qui appellent déjà
 * l'opération en tête. L'étape est une copie : l'endpoint reste dans son contrat (R1). Une seule
 * fenêtre, ouverte par le store `transfer`.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import SearchInput from "@/components/ui/SearchInput.vue";
import { countLabel } from "@/lib/format";
import { parentPath } from "@/lib/tree";
import { fold } from "@/lib/treeFilter";
import { useToastStore } from "@/stores/toasts";
import { useTransferStore } from "@/stores/transfer";
import type { TestTarget, TransferTarget, TransferTargets } from "@/types/ipc";

const transfer = useTransferStore();
const toasts = useToastStore();
const ids = { name: useId(), error: useId() };

const asked = computed(() => transfer.stepDialog);
const creating = computed(() => asked.value?.mode === "new");
/** Destinations calculées par le cœur ; la fenêtre s'ouvre une fois lues. */
const targets = ref<TransferTargets | null>(null);
const name = ref("");
const folder = ref<string | null>("");
const test = ref<string | null>(null);
const query = ref("");
const error = ref<string | null>(null);
const busy = ref(false);
const form = useTemplateRef<HTMLFormElement>("form");
const list = useTemplateRef<InstanceType<typeof ChoiceList>>("list");

const description = computed(
  () =>
    `Une copie de « ${asked.value?.source.name ?? ""} » en devient la ${creating.value ? "première" : "dernière"} étape ; l'endpoint reste dans son contrat.`,
);

/** « commandes / » : le chemin du parent, estompé devant le nom. */
function prefixOf(path: string): string | undefined {
  const parent = parentPath(path);
  return parent === "" ? undefined : `${parent.replaceAll("/", " / ")} / `;
}

/** Dossiers où ranger le nouveau test, celui des autres tests de l'opération en tête. */
const folders = computed<ChoiceItem[]>(() => {
  const proposed = targets.value?.proposed ?? null;
  return [...(targets.value?.folders ?? [])]
    .sort((a, b) => Number(b.path === proposed) - Number(a.path === proposed))
    .map(({ path }) => ({
      id: path,
      label: path === "" ? "Référentiel de tests" : path.slice(path.lastIndexOf("/") + 1),
      ...(path === "" ? {} : { prefix: prefixOf(path) }),
      ...(path === proposed ? { note: "proposé", accent: true } : {}),
    }));
});

/** Tests trouvés, ceux qui appellent déjà l'opération en tête. */
const found = computed<ChoiceItem[]>(() => {
  const words = fold(query.value).split(/\s+/).filter(Boolean);
  const all = (targets.value?.tests ?? []).filter((t) =>
    words.every((word) => fold(t.path).includes(word)),
  );
  const uses = all.filter((t) => t.uses);
  const item = (t: TestTarget, group?: string): ChoiceItem => ({
    id: t.path,
    label: t.name,
    prefix: prefixOf(t.path),
    note: countLabel(t.steps.length, "étape", "étapes"),
    ...(group === undefined ? {} : { group }),
  });
  if (uses.length === 0) return all.map((t) => item(t));
  return [
    ...uses.map((t) => item(t, "Appellent déjà cette opération")),
    ...all.filter((t) => !t.uses).map((t) => item(t, "Autres tests")),
  ];
});

/** Le choix suit la recherche : le premier test trouvé, tant que l'autre n'y est plus. */
watch(found, (items) => {
  if (!items.some((item) => item.id === test.value)) test.value = items[0]?.id ?? null;
});

watch(
  asked,
  async (current) => {
    targets.value = null;
    if (!current) return;
    error.value = null;
    query.value = "";
    test.value = null;
    try {
      const loaded = await transfer.stepTargets(current.source);
      if (asked.value !== current) return;
      name.value = loaded.testName;
      folder.value = loaded.proposed ?? "";
      targets.value = loaded;
      await nextTick();
      // Le curseur est dans le premier champ ; le nom proposé est choisi, une frappe le remplace.
      const field = form.value?.querySelector("input");
      field?.focus();
      field?.select();
    } catch (caught) {
      transfer.closeStepDialog();
      toasts.showError(caught);
    }
  },
  { immediate: true },
);

const destination = computed<TransferTarget | null>(() => {
  if (creating.value) {
    const trimmed = name.value.trim();
    return trimmed === "" ? null : { kind: "newTest", folder: folder.value ?? "", name: trimmed };
  }
  return test.value === null
    ? null
    : { kind: "step", test: test.value, position: Number.MAX_SAFE_INTEGER };
});

/** ↑ ↓ dans la recherche choisissent le test ; Début et Fin restent au texte. */
function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") list.value?.onKeydown(event);
}

async function submit(): Promise<void> {
  const source = asked.value?.source;
  if (!source || !destination.value || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await transfer.drop(source, source.projectId, destination.value);
    transfer.closeStepDialog();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="targets !== null"
    :title="creating ? 'Nouveau test' : 'Ajouter à un test'"
    :description="description"
    @close="transfer.closeStepDialog()"
  >
    <form v-if="targets !== null" ref="form" class="add-step" novalidate @submit.prevent="submit">
      <template v-if="creating">
        <label :for="ids.name" class="add-step__label">Nom du test</label>
        <input
          :id="ids.name"
          v-model="name"
          type="text"
          autocomplete="off"
          :aria-invalid="error !== null"
          :aria-describedby="error ? ids.error : undefined"
        />
        <template v-if="folders.length > 1">
          <span class="add-step__label">Ranger dans</span>
          <ChoiceList v-model="folder" :items="folders" label="Ranger dans" />
        </template>
      </template>
      <template v-else>
        <SearchInput
          v-model="query"
          label="Chercher un test"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          :aria-controls="list?.listId"
          :aria-activedescendant="list?.activeId"
          @keydown="onSearchKeydown"
        />
        <ChoiceList
          v-if="found.length > 0"
          ref="list"
          v-model="test"
          :items="found"
          label="Tests"
        />
        <p v-else class="add-step__none">Aucun test ne correspond.</p>
      </template>
      <p v-if="error" :id="ids.error" class="add-step__error" role="alert">{{ error }}</p>
      <div class="add-step__actions">
        <BaseButton @click="transfer.closeStepDialog()">Annuler</BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="busy || destination === null">
          {{ creating ? "Créer le test" : "Ajouter" }}
        </BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.add-step {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

/* Libellé d'un champ : texte secondaire, petite taille (composant Field, 2.2-b, 3.2-c). */
.add-step__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.add-step__none {
  margin: 0;
  padding: 0.75rem;
  color: var(--color-muted);
}

.add-step__error {
  margin: 0;
  color: var(--color-danger);
}

.add-step__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
