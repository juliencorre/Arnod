<script setup lang="ts">
/**
 * « Essayer une étape » (docs/plan-accueil-non-classes.md, A1 à A5) : une seule
 * entrée, qui reconnaît la nature de ce que l'on colle (le cœur décide), ou une
 * nature choisie sur sa pastille. La nature choisie ouvre son formulaire sous
 * l'entrée (`open`) ; « Envoyer » garde l'essai dans « Non classés » et l'ouvre.
 * Échap ou « Fermer » revient à l'état de départ.
 *
 * Une seule nature à choisir : « Auto ▾ » (ou la pastille reconnue) ouvre la liste des natures ;
 * l'aide est derrière « ? » (X3, 2.1-a), le catalogue à droite du titre.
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
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { IpcError } from "@/lib/ipc";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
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
const catalog = useCatalogStore();
const contracts = useContractsStore();
const navigation = useNavigationStore();
const workbench = useWorkbenchStore();
const toasts = useToastStore();
const guard = useGuard();
const ids = { title: useId(), status: useId(), error: useId(), help: useId() };
/** Aide de l'entrée, derrière « ? » (X3). */
const helpOpen = ref(false);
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
/** La nature vient du catalogue et s'exécute par son module, sans être gardée. */
// Nature jouée par le cœur hors d'une requête (module WASM, Batch) : résultat générique.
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
        `${secret.header} : la valeur ne reste pas dans le texte, elle part dans le coffre du système et l'essai l'utilise par la variable locale {{${secret.name}}}.`,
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
    const secrets = Object.fromEntries(
      (imported.value?.secrets ?? []).map((secret) => [secret.name, secret.value]),
    );
    const result = await steps.send(current.id, text.value.trim(), values.value, secrets);
    // L'instantané d'abord : « Non classés » existe avant d'être ouvert.
    catalog.apply(result.snapshot);
    // « Non classés » déjà affiché : l'essai paraît sous le contrat déduit (RC8).
    await contracts.sync(result.projectId);
    navigation.showProject(result.projectId, null);
    await workbench.openRequest(result.projectId, result.path);
    toasts.show("✓ Essai gardé dans « Non classés »");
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
        <!-- X3 : l'aide derrière un « ? », à droite du titre, ouverte au clavier. -->
        <button
          type="button"
          class="try__help"
          aria-label="Aide sur « Essayer une étape »"
          :aria-expanded="helpOpen"
          :aria-controls="ids.help"
          @click="helpOpen = !helpOpen"
        >
          ?
        </button>
        <span v-if="nature" class="try__note">{{ status }}</span>
        <BaseButton variant="link" class="try__catalog" @click="navigation.showSteps()">
          Parcourir le catalogue…
        </BaseButton>
      </div>
      <p v-show="helpOpen" :id="ids.help" class="try__about">
        Collez une adresse ou une commande cURL : Arnod reconnaît la nature d'étape et ouvre son
        formulaire. Sans projet, l'essai est gardé dans « Non classés ».
      </p>
      <div class="try__row">
        <div class="try__box" :class="{ 'try__box--idle': nature === null && text === '' }">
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
            class="try__input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            :placeholder="placeholder"
            :aria-labelledby="ids.title"
            :aria-describedby="error ? ids.error : ids.status"
            :aria-invalid="error !== null"
            @keydown="onKeydown"
          />
          <button
            v-if="nature || text"
            type="button"
            class="try__clear"
            aria-label="Fermer le formulaire et vider l'entrée"
            title="Fermer (Échap)"
            @click="reset"
          >
            ×
          </button>
        </div>
        <BaseButton v-if="sending && fromCatalog" disabled>{{ nature?.action }}</BaseButton>
        <BaseButton v-else-if="sending" @click="guard(() => steps.cancel())">Annuler</BaseButton>
        <BaseButton v-else type="submit" :variant="primary ? 'primary' : 'secondary'">
          {{ nature?.action ?? "Essayer" }}
        </BaseButton>
      </div>
      <p :id="ids.status" class="visually-hidden" aria-live="polite">{{ status }}</p>
      <NatureForm v-if="nature" v-model="values" :nature="nature" :imported="imported !== null" />
      <div v-if="importNote" class="try__import" role="note">
        <p>{{ importNote.taken }}</p>
        <p v-for="line in importNote.secrets" :key="line" class="try__secret">
          {{ line }}
        </p>
        <p v-for="line in importNote.ignored" :key="line" class="try__ignored">{{ line }}</p>
      </div>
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

.try__note {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text);
}

.try__catalog {
  margin-left: auto;
}

.try__help {
  display: inline-grid;
  place-items: center;
  align-self: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
  background-color: var(--color-surface);
  cursor: pointer;
}

.try__help[aria-expanded="true"] {
  color: var(--color-text);
  border-color: var(--color-border-control);
}

.try__help:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.try__about {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.try__row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

/* Le champ d’essai reprend la hauteur de la barre d’adresse. */
.try__box {
  display: flex;
  flex: 1;
  align-items: center;
  box-sizing: border-box;
  min-width: 0;
  height: var(--control-lg);
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface);
}

.try__box--idle {
  border-color: var(--color-border-strong);
}

.try__row > .button {
  min-height: var(--control-lg);
  padding-inline: 1.25rem;
}

.try__box:focus-within {
  border-color: var(--color-focus);
  outline: 1px solid var(--color-focus);
  outline-offset: 0;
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
.try__nature[aria-expanded="true"],
.try__help:hover {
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
  align-self: stretch;
  min-width: 0;
  padding: 0 0.75rem;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--text-body);
  color: var(--color-text);
  background: none;
}

.try__input:focus {
  outline: none;
}

.try__clear {
  margin-right: 0.25rem;
  padding: 0.25rem 0.5rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: 1rem; /* impeccable-disable-line design-system-font-size: glyphe × d'effacement (exception R1 à R8) */
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.try__clear:hover {
  color: var(--color-text);
  background: var(--color-chip);
}

.try__clear:focus-visible {
  outline: 2px solid var(--color-focus);
}

.try__import {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-sidebar);
}

.try__import p {
  margin: 0;
}

.try__secret {
  color: var(--color-text);
}

.try__ignored {
  color: var(--color-link);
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
