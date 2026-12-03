<script setup lang="ts">
/**
 * « Nouvel environnement » (3.3-b, AM34) : nom, adresse de base (la variable `baseUrl`),
 * variables reprises d'un autre environnement (secrets non copiés), place dans la chaîne,
 * protection et « Utiliser maintenant » (S10 : cochée, jamais pour un environnement protégé).
 * Le cœur crée l'environnement, le range et le rend actif (`environment_create`). Ce que
 * disaient les aides sous les champs est dans les choix eux-mêmes ou en infobulle (X3).
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { countLabel } from "@/lib/format";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ open: boolean; projectId: string }>();
const emit = defineEmits<{ close: []; created: [name: string] }>();

const workbench = useWorkbenchStore();
const ids = {
  name: useId(),
  url: useId(),
  copy: useId(),
  after: useId(),
  useNow: useId(),
  error: useId(),
};

const list = computed(() => workbench.environments[props.projectId]?.environments ?? []);

const name = ref("");
const baseUrl = ref("");
const copyFrom = ref<string | null>(null);
/** Environnement après lequel il prend place ; `null` : en tête de la chaîne. */
const after = ref<string | null>(null);
const protectedEnv = ref(false);
/** « Utiliser maintenant » ; sans effet pour un environnement protégé (S10). */
const useNow = ref(true);
const PROTECTED_NOTE = "Un environnement protégé ne devient jamais actif à sa création.";
const error = ref<string | null>(null);
const busy = ref(false);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    name.value = "";
    baseUrl.value = "";
    copyFrom.value = null;
    after.value = list.value.at(-1)?.name ?? null;
    protectedEnv.value = false;
    useNow.value = true;
    error.value = null;
  },
  { immediate: true },
);

/** « Recette · 4 variables, secrets non copiés » : ce que reprend chaque environnement. */
function copyLabel(name: string): string {
  const source = list.value.find((env) => env.name === name);
  const count = (source?.variables.length ?? 0) + (source?.locals.length ?? 0);
  return `${name} · ${countLabel(count, "variable", "variables")}, secrets non copiés`;
}

/** « Après Recette, avant Pré-production » : la place du nouveau dans la chaîne. */
function placeLabel(index: number): string {
  const before = index < 0 ? "En tête" : `Après ${list.value[index]?.name ?? ""}`;
  const next = list.value[index + 1];
  return next ? `${before}, avant ${next.name}` : `${before}, en fin de chaîne`;
}

async function submit(): Promise<void> {
  if (busy.value) return;
  if (name.value.trim() === "") {
    error.value = "Donnez un nom à l'environnement.";
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    await workbench.createEnvironment(props.projectId, {
      name: name.value.trim(),
      baseUrl: baseUrl.value.trim(),
      copyFrom: copyFrom.value,
      after: after.value,
      protected: protectedEnv.value,
      useNow: useNow.value && !protectedEnv.value,
    });
    emit("created", name.value.trim());
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog :open="open" title="Nouvel environnement" @close="emit('close')">
    <form id="new-environment" class="new-env" novalidate @submit.prevent="submit">
      <div class="new-env__field">
        <label :for="ids.name">Nom</label>
        <input
          :id="ids.name"
          v-model="name"
          type="text"
          autocomplete="off"
          placeholder="par exemple Recette client"
          :aria-invalid="error !== null"
          :aria-describedby="error ? ids.error : undefined"
        />
      </div>
      <div class="new-env__field">
        <label :for="ids.url">URL de base <span class="new-env__optional">facultatif</span></label>
        <input
          :id="ids.url"
          v-model="baseUrl"
          type="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="https://"
          title="Devient la variable baseUrl de cet environnement."
        />
      </div>
      <div class="new-env__field">
        <label :for="ids.copy"
          >Reprendre les variables de <span class="new-env__optional">facultatif</span></label
        >
        <select :id="ids.copy" v-model="copyFrom">
          <option :value="null">Aucun</option>
          <option v-for="env in list" :key="env.name" :value="env.name">
            {{ copyLabel(env.name) }}
          </option>
        </select>
      </div>
      <div class="new-env__field">
        <label :for="ids.after">Position dans la chaîne</label>
        <select :id="ids.after" v-model="after">
          <option :value="null">{{ placeLabel(-1) }}</option>
          <option v-for="(env, index) in list" :key="env.name" :value="env.name">
            {{ placeLabel(index) }}
          </option>
        </select>
      </div>
      <label class="new-env__check">
        <input v-model="protectedEnv" type="checkbox" />
        Protégé : confirmer avant toute écriture
      </label>
      <label class="new-env__check" :title="protectedEnv ? PROTECTED_NOTE : undefined">
        <input
          :checked="useNow && !protectedEnv"
          type="checkbox"
          :disabled="protectedEnv"
          :aria-describedby="protectedEnv ? ids.useNow : undefined"
          @change="useNow = ($event.target as HTMLInputElement).checked"
        />
        Utiliser maintenant
        <span v-if="protectedEnv" :id="ids.useNow" class="visually-hidden">{{
          PROTECTED_NOTE
        }}</span>
      </label>
      <p v-if="error" :id="ids.error" class="new-env__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="emit('close')">Annuler</BaseButton>
      <BaseButton variant="primary" type="submit" form="new-environment" :disabled="busy">
        Créer
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.new-env {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.new-env__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.new-env__field label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-env__optional {
  margin-left: 0.25rem;
  font-style: italic;
}

.new-env__check {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  font-size: var(--text-body);
}

.new-env__error {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-danger);
}
</style>
