<script setup lang="ts">
/**
 * « Ranger dans un projet » (2.2-d ; étude des parcours D6, D7), ouvert par « Ranger ▾ › Dans un
 * projet… » d'un essai de « Non classés » : les essais du contrat déduit vont dans un projet du
 * workspace courant (tous sur « Tous les projets »), sous une copie du contrat ou sous un contrat
 * du projet. Le dernier projet ouvert est proposé ; « Créer un projet… » ferme la fenêtre et ouvre
 * celle du nouveau projet. Le cœur range ; la notification propose « Annuler ».
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useDialogStore } from "@/stores/dialogs";
import { useNavigationStore } from "@/stores/navigation";
import { useToastStore } from "@/stores/toasts";
import type { ContractSummary } from "@/types/ipc";

const props = defineProps<{ open: boolean; projectId: string; contract: ContractSummary }>();
const emit = defineEmits<{ close: [] }>();

const catalog = useCatalogStore();
const contracts = useContractsStore();
const navigation = useNavigationStore();
const dialogs = useDialogStore();
const toasts = useToastStore();
const ids = { contract: useId(), error: useId() };

/** Projets qui peuvent recevoir les essais : ceux du workspace courant, sauf « Non classés ». */
const candidates = computed(() => {
  const workspace = navigation.currentWorkspaceId;
  return (workspace === null ? catalog.projects : catalog.projectsOf(workspace)).filter(
    (p) => p.id !== props.projectId && p.status !== "missing" && !catalog.isInbox(p.id),
  );
});
/** Le dernier ouvert d'abord (D7). */
const last = computed(() => navigation.lastOpened(candidates.value.map((p) => p.id)));
const items = computed<ChoiceItem[]>(() =>
  [...candidates.value]
    .sort((a, b) => Number(b.id === last.value) - Number(a.id === last.value))
    .map((p) => ({
      id: p.id,
      label: p.name,
      note: p.id === last.value ? "dernier ouvert" : undefined,
    })),
);

const target = ref<string | null>(null);
/** Contrat choisi dans le projet ; vide : une copie du contrat déduit. */
const into = ref("");
const error = ref<string | null>(null);
const busy = ref(false);

const count = computed(() =>
  props.contract.resources.reduce(
    (n, r) => n + r.operations.reduce((m, o) => m + o.requests.length, 0),
    props.contract.unplaced.length,
  ),
);
const targetContracts = computed(() =>
  (contracts.lists[target.value ?? ""] ?? []).filter((c) => c.error === null),
);
const note = computed(() =>
  into.value === ""
    ? "Le contrat déduit et ses essais sont copiés tels quels dans le projet."
    : "Chaque essai rejoint l'opération qui sert son chemin ; son adresse prend {{baseUrl}}. Le contrat du projet n'est pas modifié ; un essai sans opération reste dans « Non classés ».",
);
const targetName = computed(() => catalog.projectById(target.value ?? "")?.name ?? "");

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    target.value = items.value[0]?.id ?? null;
    into.value = "";
    error.value = null;
  },
  { immediate: true },
);
watch(target, (id) => {
  into.value = "";
  if (id !== null) void contracts.loadList(id).catch(() => undefined);
});

function createProject(): void {
  emit("close");
  dialogs.openNewProject(navigation.currentWorkspaceId);
}

async function submit(): Promise<void> {
  const to = target.value;
  if (busy.value || to === null) return;
  busy.value = true;
  error.value = null;
  const inbox = props.projectId;
  const name = targetName.value;
  try {
    const filed = await contracts.fileTrials(
      inbox,
      props.contract.path,
      to,
      into.value === "" ? null : into.value,
    );
    emit("close");
    const n = filed.moved.length;
    const rest =
      filed.left.length > 0
        ? ` ; ${String(filed.left.length)} sans opération restent dans « Non classés »`
        : "";
    toasts.show(
      `${String(n)} essai${n > 1 ? "s" : ""} rangé${n > 1 ? "s" : ""} dans ${name} › ${filed.contractName}${rest}.`,
      {
        action: {
          label: "Annuler",
          run: () => contracts.undoFiling(inbox, to, filed.undoToken),
        },
      },
    );
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="open"
    title="Ranger dans un projet"
    :description="`${String(count)} essai${count > 1 ? 's' : ''} de « ${contract.name} » quitte${count > 1 ? 'nt' : ''} « Non classés ».`"
    @close="emit('close')"
  >
    <form class="filing" novalidate @submit.prevent="submit">
      <span class="filing__label">Projet</span>
      <ChoiceList v-model="target" :items="items" label="Projet">
        <template #footer>
          <button type="button" class="filing__create" @click="createProject">
            Créer un projet…
          </button>
        </template>
      </ChoiceList>
      <template v-if="target !== null">
        <label :for="ids.contract" class="filing__label">Contrat de service</label>
        <select :id="ids.contract" v-model="into" class="filing__select">
          <option value="">Nouveau contrat : copie de « {{ contract.name }} »</option>
          <option v-for="c in targetContracts" :key="c.path" :value="c.path">
            {{ c.name }}{{ c.deduced ? "" : ` v${c.version}` }}
          </option>
        </select>
        <p class="filing__note">{{ note }}</p>
      </template>
      <p v-if="error" :id="ids.error" class="filing__error" role="alert">{{ error }}</p>
      <div class="filing__actions">
        <BaseButton @click="emit('close')">Annuler</BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="busy || target === null">
          Ranger
        </BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.filing {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

/* Libellé d'un champ : texte secondaire, petite taille (composant Field, 2.2-d). */
.filing__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.filing__select {
  min-height: var(--control-md);
}

/* « Créer un projet… » : une ligne de la liste, hors des options (2.2-d). */
.filing__create {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: none;
  border-radius: var(--radius-sm);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.filing__create:hover {
  background-color: var(--color-chip);
}

.filing__create:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.filing__note {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  line-height: 1.5;
  background: var(--color-chip);
}

.filing__error {
  margin: 0;
  color: var(--color-danger);
}

.filing__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
