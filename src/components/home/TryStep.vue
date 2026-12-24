<script setup lang="ts">
/**
 * « Essayer une étape » (docs/plan-accueil-non-classes.md, A1 à A5) : une seule
 * entrée, qui reconnaît la nature de ce que l'on colle (le cœur décide), ou une
 * nature choisie sur sa pastille. La nature choisie ouvre son formulaire sous
 * l'entrée (`open`) ; « Essayer », le même mot pour toutes (docs/plan-meme-barre.md, MB8), envoie
 * la requête, gardée dans « Non classés » et ouverte, ou joue la nature et montre son résultat.
 * Échap ou « × » revient à l'état de départ.
 *
 * Une seule nature à choisir : « Auto ▾ » (ou la pastille reconnue) ouvre la liste des natures ;
 * l'aide et l'origine de la nature sont derrière « ? » (X3, 2.1-a), le catalogue à droite du titre.
 *
 * Une commande cURL collée (docs/plan-mvp-b-saisie-curl.md, 2.1-a sexies) est lue par le cœur :
 * méthode, adresse, en-têtes et corps passent dans le formulaire, le jeton est retiré du texte
 * (gardé au coffre à l'envoi), les options sans équivalent sont signalées.
 */
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import NatureForm from "@/components/home/NatureForm.vue";
import StepRunOutput from "@/components/home/StepRunOutput.vue";
import NaturePill from "@/components/steps/NaturePill.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useTrialSend } from "@/composables/useTrialSend";
import { IpcError } from "@/lib/ipc";
import { originNote, trialNote } from "@/lib/steps";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import type { CurlImport, Detection, StepRunResult } from "@/types/ipc";

/**
 * `autofocus` : l'entrée a le focus au chargement, en tête de l'accueil (ER5). `primary` :
 * « Essayer » est le bouton plein de la vue (un seul par vue, 1.1-e, 2.1-a bis).
 */
const props = withDefaults(
  defineProps<{ headingLevel?: 2 | 3; autofocus?: boolean; primary?: boolean }>(),
  { headingLevel: 2, autofocus: false, primary: true },
);
const emit = defineEmits<{ open: [boolean] }>();

const steps = useStepsStore();
const navigation = useNavigationStore();
const toasts = useToastStore();
const guard = useGuard();
const sendTrial = useTrialSend();
const ids = { title: useId(), status: useId(), error: useId() };
const input = useTemplateRef<HTMLInputElement>("input");

const text = ref("");
const chosen = ref<string | null>(null);
const detected = ref<Detection | null>(null);
const values = ref<Record<string, string>>({});
const sending = ref(false);
const error = ref<string | null>(null);
/** Résultat d'une nature du catalogue (module WASM), montré sous le formulaire (2.1-a ter). */
const result = ref<StepRunResult | null>(null);
/** Commande cURL collée : secrets retirés et options signalées, jusqu'à la fin de l'essai. */
const imported = ref<CurlImport | null>(null);

const nature = computed(() => steps.nature(chosen.value ?? detected.value?.nature ?? null));
/** Titre de la sortie du résultat : ce qu'affiche un traitement, lit SFTP ou répond un service. */
const outputLabel = computed(() => {
  const id = nature.value?.id;
  return id === "batch" ? "Sortie" : id === "sftp" ? "Contenu" : "Réponse";
});
/** Nature du catalogue (module, Batch, SFTP) : jouée par `steps_run`, rien n'est gardé. */
const fromCatalog = computed(() => nature.value?.origin === "catalog");

const placeholder = computed(() =>
  nature.value ? nature.value.subject.placeholder : "Une adresse ou une commande cURL…",
);
/** Nom accessible de « Auto ▾ » : la nature choisie, reconnue, ou « Auto ». */
const natureLabel = computed(() => {
  if (!nature.value) return "Auto";
  return chosen.value === null ? `${nature.value.name}, reconnue` : nature.value.name;
});
/** « Auto ▾ » : reconnaissance par le cœur, ou une nature choisie (menuitemradio). */
const natureItems = computed<MenuItem[]>(() => [
  {
    id: "",
    label: "Auto",
    hint: "Reconnue d'après la saisie",
    checked: chosen.value === null,
    radio: true,
  },
  ...steps.trialNatures.map((item) => ({
    id: item.id,
    label: item.name,
    hint: item.title,
    checked: chosen.value === item.id,
    radio: true,
  })),
]);
const status = computed(() => {
  if (!nature.value) return "";
  if (imported.value) return "Reconnu : une commande cURL.";
  // « Une requête HTTP » devient « Reconnu : une requête HTTP. » (2.1-a ter).
  const title = nature.value.title;
  return chosen.value === null
    ? `Reconnu : ${title.charAt(0).toLocaleLowerCase("fr") + title.slice(1)}.`
    : "Nature choisie : le formulaire s'ouvre en dessous.";
});

/** Conséquence de l'essai, sous le formulaire : elle n'est jamais derrière « ? » seulement. */
const note = computed(() => (nature.value ? trialNote(nature.value, values.value) : null));

watch(
  nature,
  (next) => {
    emit("open", next !== null);
  },
  { immediate: true },
);

onMounted(() => {
  steps.load().catch((cause: unknown) => {
    toasts.showError(cause);
  });
  if (props.autofocus) input.value?.focus();
});

// Le cœur reconnaît la nature ; une méthode en tête passe dans le formulaire.
watch(text, async (value) => {
  error.value = null;
  const found = value.trim() === "" ? null : await steps.detect(value).catch(() => null);
  if (text.value !== value) return;
  detected.value = found;
  // Entrée vidée : la commande collée et son jeton sont oubliés.
  if (value.trim() === "") imported.value = null;
  if (found?.curl) {
    // Une commande cURL remplace tout le formulaire ; l'entrée garde l'adresse.
    imported.value = found.curl;
    values.value = { ...found.values };
    text.value = found.subject;
  } else if (found && Object.keys(found.values).length > 0 && found.subject !== value.trim()) {
    values.value = { ...values.value, ...found.values };
    text.value = found.subject;
  }
});

/** Ce que la commande cURL a donné, en une phrase (2.1-a sexies). */
const importNote = computed(() => {
  const curl = imported.value;
  if (!curl) return null;
  const headers = (values.value.headers ?? "").split("\n").filter((l) => l.trim() !== "").length;
  const parts = ["méthode", "adresse"];
  if (headers > 0) parts.push(headers === 1 ? "un en-tête" : `${String(headers)} en-têtes`);
  if ((values.value.body ?? "").trim() !== "") parts.push("le corps");
  const taken = `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1] ?? ""}`;
  return {
    taken: `Repris de la commande : ${taken}.`,
    secrets: curl.secrets.map(
      (secret) =>
        `${secret.header} : la valeur va au coffre du système à l'envoi, dans la variable locale {{${secret.name}}}, jamais dans le projet.`,
    ),
    ignored: curl.ignored.map((item) => `${item.option} est ignorée : ${item.reason}.`),
  };
});

function choose(id: string): void {
  chosen.value = id === "" ? null : id;
  error.value = null;
  result.value = null;
  void nextTick(() => input.value?.focus());
}

function reset(): void {
  text.value = "";
  chosen.value = null;
  detected.value = null;
  values.value = {};
  error.value = null;
  result.value = null;
  imported.value = null;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && (text.value !== "" || nature.value !== null)) {
    event.preventDefault();
    reset();
  }
}

async function send(): Promise<void> {
  const current = nature.value;
  if (current === null) {
    error.value =
      "Arnod ne reconnaît pas cette saisie : collez une adresse http(s)://, ou choisissez une nature.";
    return;
  }
  if (text.value.trim() === "") {
    error.value = `Saisissez d'abord : ${current.subject.label.toLowerCase()}.`;
    void nextTick(() => input.value?.focus());
    return;
  }
  sending.value = true;
  error.value = null;
  if (fromCatalog.value) {
    try {
      result.value = await steps.run(current.id, text.value.trim(), values.value);
    } catch (cause) {
      result.value = null;
      error.value = cause instanceof IpcError ? cause.message : String(cause);
    } finally {
      sending.value = false;
    }
    return;
  }
  try {
    await sendTrial(current.id, text.value.trim(), values.value, imported.value);
    reset();
  } catch (cause) {
    if (!(cause instanceof IpcError && cause.kind === "cancelled")) {
      error.value = cause instanceof IpcError ? cause.message : String(cause);
    }
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <section class="try" :aria-labelledby="ids.title">
    <form class="try__form" novalidate @submit.prevent="send">
      <div class="try__head">
        <component :is="`h${headingLevel}`" :id="ids.title" class="try__title">
          Essayer une étape
        </component>
        <HelpButton label="Aide sur « Essayer une étape »">
          <p>
            Collez une adresse ou une commande cURL : Arnod reconnaît la nature d'étape et ouvre son
            formulaire.
          </p>
          <p v-if="!fromCatalog">
            Sans projet, l'essai est gardé dans « Non classés », avec des assertions proposées
            d'après la réponse reçue.
          </p>
          <p v-if="nature">{{ originNote(nature) }}</p>
        </HelpButton>
        <BaseButton variant="link" class="try__catalog" @click="navigation.showSteps()">
          Parcourir le catalogue…
        </BaseButton>
      </div>
      <div class="try__row">
        <div class="try__box field-group">
          <BaseMenu
            class="try__menu"
            :items="natureItems"
            label="Nature de l'étape"
            heading="Nature de l'étape"
            @select="choose"
          >
            <template #trigger="{ attrs }">
              <button
                v-bind="attrs"
                type="button"
                class="try__nature"
                :aria-label="`Nature de l'étape : ${natureLabel}`"
              >
                <NaturePill v-if="nature" :name="nature.name" :family="nature.family" />
                <span v-else class="try__auto">Auto</span>
                <span class="try__caret" aria-hidden="true">▾</span>
              </button>
            </template>
          </BaseMenu>
          <input
            ref="input"
            v-model="text"
            class="try__input field--bare"
            type="text"
            spellcheck="false"
            autocomplete="off"
            :placeholder="placeholder"
            :aria-labelledby="ids.title"
            :aria-describedby="error ? ids.error : ids.status"
            :aria-invalid="error !== null"
            @keydown="onKeydown"
          />
          <RowRemoveButton
            v-if="nature || text"
            class="try__clear"
            label="Vider l'entrée et fermer le formulaire (Échap)"
            @click="reset"
          />
        </div>
        <BaseButton v-if="sending && !fromCatalog" @click="guard(() => steps.cancel())"
          >Annuler</BaseButton
        >
        <BaseButton
          v-else
          type="submit"
          :variant="primary && !sending ? 'primary' : 'secondary'"
          :disabled="sending"
          >Essayer</BaseButton
        >
      </div>
      <p :id="ids.status" class="visually-hidden try__status" aria-live="polite">{{ status }}</p>
      <NatureForm v-if="nature" v-model="values" :nature="nature">
        <p v-if="note" class="try__note">{{ note }}</p>
        <div v-if="importNote" class="try__import" role="note">
          <p>{{ importNote.taken }}</p>
          <p v-for="line in importNote.secrets" :key="line">{{ line }}</p>
          <p v-for="line in importNote.ignored" :key="line" class="try__ignored">{{ line }}</p>
        </div>
      </NatureForm>
      <p v-if="sending" class="try__sending" role="status">
        {{ fromCatalog ? "Exécution en cours…" : "Envoi en cours…" }}
      </p>
      <p v-if="error" :id="ids.error" class="try__error" role="alert">{{ error }}</p>
      <StepRunOutput v-if="result && !sending" :result="result" :output-label="outputLabel" />
    </form>
  </section>
</template>

<style scoped>
.try {
  width: 100%;
}

.try__form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.try__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.625rem;
}

.try__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.try__catalog {
  margin-left: auto;
}

.try__row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.try__box {
  flex: 1;
  min-width: 0;
  height: var(--control-lg);
  overflow: hidden;
}

.try__row > .button {
  min-height: var(--control-lg);
  padding-inline: 1.25rem;
}

/* Le menu « Auto ▾ » occupe la hauteur du champ (2.1-a). */
.try__menu {
  display: flex;
  align-self: stretch;
}

.try__nature {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  align-self: stretch;
  padding: 0 0.625rem;
  border: 0;
  border-right: 1px solid var(--color-border);
  font: inherit;
  background: var(--color-sidebar);
  cursor: pointer;
}

.try__nature:hover,
.try__nature[aria-expanded="true"] {
  background-color: var(--color-chip);
}

.try__nature:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.try__caret {
  font-size: var(--text-caption);
  color: var(--color-muted);
}

.try__auto {
  display: inline-flex;
  align-items: center;
  height: 1.25rem;
  padding: 0 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-body);
  font-weight: 600;
  color: var(--color-text);
}

.try__input {
  flex: 1;
  min-width: 0;
  padding: 0 0.75rem;
  font-family: var(--font-mono);
}

.try__clear {
  margin-right: 0.5rem;
}

.try__note,
.try__import {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.try__import {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.try__import p {
  margin: 0;
}

/* Ce qui n'a pas été repris de la commande se lit avant d'envoyer. */
.try__ignored {
  color: var(--color-text);
}

.try__sending {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.try__error {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-danger);
}
</style>
