<script setup lang="ts">
/**
 * « Transférer vers les templates » (3.2-d, R19), ouvert par le menu ⋯ d'une requête liée d'un
 * projet : le nom, « Ranger dans » et les valeurs écrites en dur (adresse, en-têtes, paramètres,
 * corps), à cocher pour en faire des paramètres. Le cœur crée le template ; la requête d'origine
 * reste telle quelle.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { useContractsStore } from "@/stores/contracts";
import { useTemplatesStore } from "@/stores/templates";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Literal } from "@/types/ipc";

const props = defineProps<{ open: boolean; editorKey: string }>();
const emit = defineEmits<{ close: [] }>();

const workbench = useWorkbenchStore();
const templates = useTemplatesStore();
const contracts = useContractsStore();
const toasts = useToastStore();
const ids = { name: useId(), place: useId(), places: useId() };

const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const name = ref("");
const place = ref("");
const places = ref<string[]>([]);
const literals = ref<(Literal & { picked: boolean })[]>([]);
const error = ref<string | null>(null);
const busy = ref(false);
/** Prête à montrer : les valeurs écrites en dur sont lues. */
const ready = ref(false);

watch(
  () => props.open,
  async (open) => {
    ready.value = false;
    const current = editor.value;
    if (!open || !current) return;
    const { projectId, path } = current;
    name.value = current.draft?.name ?? "";
    error.value = null;
    try {
      // La version enregistrée est celle que le cœur transfère.
      await workbench.save(props.editorKey);
      const [found, categories] = await Promise.all([
        templates.literals(projectId, path),
        templates.categories(projectId),
      ]);
      // Une valeur d'un identifiant ou d'une quantité change d'une utilisation à l'autre : cochée.
      literals.value = found.map((l) => ({ ...l, picked: !/coupon|code|lang/i.test(l.name) }));
      places.value = categories;
      place.value = categories[0] ?? "";
      ready.value = true;
    } catch (caught) {
      emit("close");
      toasts.showError(caught);
    }
  },
  { immediate: true },
);

async function submit(): Promise<void> {
  const projectId = editor.value?.projectId;
  const path = editor.value?.path;
  if (busy.value || !projectId || !path || name.value.trim() === "") return;
  busy.value = true;
  error.value = null;
  try {
    await templates.fromRequest(
      projectId,
      path,
      name.value.trim(),
      place.value,
      literals.value.filter((l) => l.picked).map((l) => l.name),
    );
    await contracts.sync(projectId);
    emit("close");
    toasts.show(`« ${name.value.trim()} » rejoint les templates.`);
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="open && ready"
    title="Transférer vers les templates"
    :description="`Le test « ${editor?.draft?.name ?? ''} » devient un template.`"
    @close="emit('close')"
  >
    <form class="transfer-template" novalidate @submit.prevent="submit">
      <label :for="ids.name" class="transfer-template__label">Nom du template</label>
      <input :id="ids.name" v-model="name" class="transfer-template__input" autocomplete="off" />
      <label :for="ids.place" class="transfer-template__label">Ranger dans</label>
      <input
        :id="ids.place"
        v-model="place"
        class="transfer-template__input"
        :list="ids.places"
        placeholder="templates /"
      />
      <datalist :id="ids.places">
        <option v-for="item in places" :key="item" :value="item" />
      </datalist>
      <p class="transfer-template__note">
        Valeurs saisies dans le test : lesquelles pourront changer à chaque utilisation ?
      </p>
      <label v-for="literal in literals" :key="literal.location" class="transfer-template__literal">
        <input v-model="literal.picked" type="checkbox" />
        <code>{{ literal.name }}</code> <span>{{ literal.value }}</span>
        <span class="transfer-template__note">{{
          literal.picked ? "devient un paramètre" : "reste fixe"
        }}</span>
      </label>
      <p v-if="literals.length === 0" class="transfer-template__note">
        Aucune valeur écrite dans le corps ni dans les paramètres de l'adresse.
      </p>
      <p class="transfer-template__note">
        Les valeurs actuelles deviennent les valeurs par défaut. Le test est retiré de l'endpoint.
      </p>
      <p v-if="error" class="transfer-template__error" role="alert">{{ error }}</p>
      <div class="transfer-template__actions">
        <BaseButton @click="emit('close')">Annuler</BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="busy || name.trim() === ''">
          Transférer
        </BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.transfer-template {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  width: min(32rem, 80vw);
}

/* Libellé d'un champ : texte secondaire, petite taille (composant Field). */
.transfer-template__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.transfer-template__input {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

.transfer-template__input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.transfer-template__literal {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.transfer-template__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.transfer-template__error {
  margin: 0;
  color: var(--color-danger);
}

.transfer-template__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
