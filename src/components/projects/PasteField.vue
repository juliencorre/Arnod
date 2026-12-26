<script setup lang="ts">
/**
 * Champ à coller de l'accueil d'un projet (docs/plan-accueil-du-projet.md, PA3, PA8 ; 1.2-d, d ter,
 * d septies) : une adresse ou une commande cURL y crée un test, qui s'ouvre et part aussitôt ; dans
 * « Non classés », un essai. Refusée, la saisie reste dans le champ et la raison s'écrit dessous.
 * Pendant qu'un fichier est glissé sur l'accueil (`dropping`, PA4, d sexies), il dit où il va.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useTrialSend } from "@/composables/useTrialSend";
import { IpcError } from "@/lib/ipc";
import { useCatalogStore } from "@/stores/catalog";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { CurlIgnored, KeptSecret } from "@/types/ipc";

const props = defineProps<{ projectId: string; dropping: boolean }>();

const PROMPT = "Collez une adresse ou une commande cURL, ou déposez un contrat";

const catalog = useCatalogStore();
const workbench = useWorkbenchStore();
const steps = useStepsStore();
const toasts = useToastStore();
const guard = useGuard();
const sendTrial = useTrialSend();
const errorId = useId();

const text = ref("");
const error = ref<string | null>(null);
const busy = ref(false);
const inbox = computed(() => catalog.isInbox(props.projectId));
const projectName = computed(() => catalog.projectById(props.projectId)?.name ?? "");

watch(text, () => {
  error.value = null;
});

/** Ce que la requête ne porte pas : secrets rangés au coffre, options de cURL sans équivalent. */
function announce(secrets: KeptSecret[], ignored: CurlIgnored[]): void {
  const notes = [
    ...secrets.map(
      ({ name, header }) =>
        `${header} : la valeur est dans le coffre du système, la requête lit {{${name}}}.`,
    ),
    ...ignored.map(({ option, reason }) => `${option} est ignorée : ${reason}.`),
  ];
  if (notes.length > 0) toasts.show(notes.join(" "));
}

/** « Non classés » : la requête part d'abord, et n'est gardée que si elle reçoit une réponse. */
async function tryOut(input: string): Promise<void> {
  const found = await steps.detect(input);
  if (found?.nature !== "rest")
    throw new Error("Ce n'est ni une adresse complète (https://…) ni une commande cURL.");
  const curl = found.curl ?? null;
  await sendTrial(found.nature, found.subject, found.values, curl);
  if (curl) announce(curl.secrets, curl.ignored);
}

async function create(input: string): Promise<void> {
  const { secrets, ignored } = await workbench.createFromText(props.projectId, input);
  announce(secrets, ignored);
}

async function submit(): Promise<void> {
  const input = text.value.trim();
  if (input === "" || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await (inbox.value ? tryOut(input) : create(input));
    text.value = "";
  } catch (caught) {
    // Un essai annulé garde sa saisie, sans rien dire.
    if (!(caught instanceof IpcError && caught.kind === "cancelled"))
      error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}

/** Échap vide le champ, comme l'entrée de l'accueil d'Arnod. */
function onEscape(event: KeyboardEvent): void {
  if (text.value === "" || busy.value) return;
  event.preventDefault();
  text.value = "";
}
</script>

<template>
  <form class="paste" novalidate @submit.prevent="submit">
    <div
      class="paste__box"
      :class="{ 'paste__box--filled': text !== '', 'paste__box--refused': error !== null }"
    >
      <input
        v-model="text"
        class="paste__input"
        type="text"
        spellcheck="false"
        autocomplete="off"
        :placeholder="PROMPT"
        :aria-label="PROMPT"
        :aria-invalid="error !== null"
        :aria-describedby="error === null ? undefined : errorId"
        :readonly="busy"
        @keydown.esc="onEscape"
      />
      <BaseButton v-if="busy && inbox" small @click="guard(() => steps.cancel())"
        >Annuler</BaseButton
      >
      <BaseButton v-else type="submit" small :disabled="busy || text.trim() === ''"
        >Essayer</BaseButton
      >
      <p v-if="dropping" class="paste__drop">
        Déposez pour ajouter ce contrat à « {{ projectName }} »
      </p>
    </div>
    <p v-if="error !== null" :id="errorId" class="paste__error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
.paste__box {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  box-sizing: border-box;
  /* Un bouton compact et 7 px autour. */
  min-height: calc(var(--control-sm) + 1rem);
  padding: 0 0.4375rem 0 0.875rem;
  border: 1px dashed var(--color-border-control);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.paste__box--filled,
.paste__box:focus-within {
  border-style: solid;
  border-color: var(--color-focus);
}

.paste__box:has(.paste__input:focus) {
  outline: 1px solid var(--color-focus);
}

.paste__box--refused,
.paste__box--refused:focus-within {
  border-color: var(--color-danger);
}

.paste__box--refused:has(.paste__input:focus) {
  outline-color: var(--color-danger);
}

.paste__input {
  flex: 1;
  align-self: stretch;
  min-width: 0;
  padding: 0;
  border: 0;
  font-family: var(--font-mono);
  color: var(--color-text);
  background: none;
}

.paste__input:focus {
  outline: none;
}

/* Par-dessus le champ, qui garde sa saisie et son focus. */
.paste__drop {
  position: absolute;
  inset: -1px;
  display: flex;
  align-items: center;
  margin: 0;
  padding: 0 0.875rem;
  border: 1px solid var(--color-focus);
  border-radius: var(--radius-lg);
  font-weight: 600;
  color: var(--color-link);
  background-color: var(--color-accent-soft);
  pointer-events: none;
}

.paste__error {
  margin: 0.375rem 0 0;
  overflow-wrap: anywhere;
  color: var(--color-danger);
}
</style>
