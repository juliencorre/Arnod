<script setup lang="ts">
/**
 * Réglages du projet → Authentification (3.4-a), ouverts par le menu ⋯ du projet : réglée une
 * fois, reprise par les requêtes qui l'héritent. OAuth 2 par identifiants client : le secret va
 * au coffre de l'environnement, le fichier n'en garde que la référence ; le jeton de
 * l'environnement est obtenu et renouvelé seul (lot H, docs/plan-mvp-h-reseau-auth.md).
 * L'environnement du secret et du jeton se choisit dans la fenêtre (carte « Jeton », S14),
 * l'actif d'abord ; l'explication est derrière le « ? » de cette carte (X3).
 * Les réglages s'enregistrent seuls, comme une requête (ER2) : fermer enregistre d'abord ce qui
 * attend, et un échec garde la fenêtre ouverte.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import SaveState from "@/components/ui/SaveState.vue";
import ExitCriteriaSettings from "@/components/campaigns/ExitCriteriaSettings.vue";
import AuthEditor from "@/components/workbench/AuthEditor.vue";
import { useAutosave } from "@/composables/useAutosave";
import { authLabel, formatClock } from "@/lib/auth";
import { envSwatch } from "@/lib/environments";
import { onTablistKeydown } from "@/lib/tablist";
import { countLabel } from "@/lib/format";
import { useCatalogStore } from "@/stores/catalog";
import { useNetworkStore } from "@/stores/network";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Auth, Inherited } from "@/types/ipc";

const network = useNetworkStore();
const catalog = useCatalogStore();
const workbench = useWorkbenchStore();
const toasts = useToastStore();
const secretId = useId();
const environmentId = useId();
const helpId = useId();

const projectId = computed(() => network.projectSettings?.projectId ?? null);
/** Onglet affiché (6.5-a : « Critères de sortie »). */
const tab = computed(() => network.projectSettings?.tab ?? "auth");
const criteriaPanel = ref<{ flush: () => Promise<boolean> } | null>(null);

async function showTab(next: "auth" | "criteria"): Promise<void> {
  const settings = network.projectSettings;
  if (!settings || settings.tab === next) return;
  if (settings.tab === "criteria" && criteriaPanel.value && !(await criteriaPanel.value.flush()))
    return;
  if (settings.tab === "auth" && !(await autosave.flush())) return;
  settings.tab = next;
}
const projectName = computed(
  () => catalog.projects.find((p) => p.id === projectId.value)?.name ?? "",
);
/** Environnement du secret client et du jeton (S14) : l'actif à l'ouverture, puis celui choisi. */
const environment = ref<string | null>(null);
watch(
  projectId,
  (id) => {
    environment.value = id === null ? null : workbench.activeEnvironment(id);
  },
  { immediate: true },
);
const environments = computed(() =>
  projectId.value === null
    ? []
    : (workbench.environments[projectId.value]?.environments ?? []).map((env) => env.name),
);
/** Couleur de l'environnement choisi, en pastille devant la liste (3.4-a). */
const environmentColor = computed(() => {
  const id = projectId.value;
  if (id === null) return null;
  const env = workbench.environments[id]?.environments.find((e) => e.name === environment.value);
  return env ? envSwatch(env.color) : null;
});
/** Aide de la carte « Jeton », derrière son « ? » (X3). */
const helpOpen = ref(false);
const view = computed(() => network.projectAuth);

/** Brouillon de l'authentification, repris de la vue renvoyée par le cœur. */
const draft = ref<Auth | null>(null);
const secret = ref("");
const busy = ref(false);

/** Enregistre le brouillon et le secret saisi (au coffre) : une copie, la saisie peut continuer. */
async function saveDraft(): Promise<void> {
  const id = projectId.value;
  const env = environment.value;
  if (id === null || env === null || !draft.value) return;
  const auth = JSON.parse(JSON.stringify(draft.value)) as Auth;
  await network.saveProjectAuth(id, env, auth, secret.value || null);
}

const autosave = useAutosave(
  () => (draft.value ? { auth: draft.value, secret: secret.value } : null),
  saveDraft,
);
const saveState = autosave.state;
const saveError = autosave.error;

// Le brouillon est repris de la vue à son chargement seulement : une réponse à un
// enregistrement, un jeton renouvelé ou oublié ne remplacent pas une saisie en cours.
watch(
  view,
  (current, previous) => {
    if (current !== null && previous !== null && previous !== undefined) return;
    draft.value = current ? (JSON.parse(JSON.stringify(current.auth)) as Auth) : null;
    secret.value = "";
    autosave.reset();
  },
  { immediate: true },
);

async function close(): Promise<void> {
  if (criteriaPanel.value && !(await criteriaPanel.value.flush())) return;
  if (await autosave.flush()) network.closeProjectSettings();
}

const NO_INHERIT: Inherited = {
  auth: null,
  headers: [],
  settings: { timeoutMs: 30000, followRedirects: true, maxRedirects: 5, encodeUrl: true },
  variables: [],
};

const token = computed(() => view.value?.token ?? null);

function overrideText(o: { label: string; type: Auth["type"]; other: string; count: number }) {
  if (o.label === "") return `${countLabel(o.count, "requête", "requêtes")} sans authentification`;
  const kind = authLabel(o.type, o.other);
  return o.label.startsWith("dossier")
    ? `le ${o.label} (${kind}, ${countLabel(o.count, "requête", "requêtes")})`
    : `la ${o.label} (${kind})`;
}

async function run(action: () => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    await action();
  } catch (error) {
    toasts.showError(error);
  } finally {
    busy.value = false;
  }
}

/** V3 lot D (AU2) : le jeton s'obtient par une connexion dans le navigateur. */
const loginFlow = computed(
  () => view.value?.auth.type === "oauth2" && view.value.auth.oauth2.flow === "authorizationCode",
);

function renew(): Promise<void> {
  return run(async () => {
    if (projectId.value === null || environment.value === null) return;
    await network.renewToken(projectId.value, environment.value);
  });
}

function forget(): Promise<void> {
  return run(async () => {
    if (projectId.value === null || environment.value === null) return;
    await network.forgetToken(projectId.value, environment.value);
  });
}

/**
 * « Environnement : » de la carte du jeton (S14) : ce qui attend est enregistré dans l'ancien,
 * puis le jeton et le secret de `next` sont relus ; la saisie du secret repart de zéro.
 */
async function chooseEnvironment(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const id = projectId.value;
  const next = select.value;
  if (id === null || next === environment.value) return;
  if (!(await autosave.flush())) {
    select.value = environment.value ?? "";
    return;
  }
  await run(async () => {
    await network.loadProjectAuth(id, next);
    environment.value = next;
    secret.value = "";
    autosave.reset();
  });
  select.value = environment.value ?? "";
}
</script>

<template>
  <BaseDialog
    :open="network.projectSettings !== null"
    :title="`${projectName} · Réglages du projet`"
    wide
    @close="close"
  >
    <div class="settings">
      <div
        role="tablist"
        aria-label="Réglages du projet"
        class="settings__tabs"
        @keydown="onTablistKeydown"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'auth'"
          :tabindex="tab === 'auth' ? 0 : -1"
          class="settings__tab"
          @click="showTab('auth')"
        >
          Authentification
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'criteria'"
          :tabindex="tab === 'criteria' ? 0 : -1"
          class="settings__tab"
          @click="showTab('criteria')"
        >
          Critères de sortie
        </button>
      </div>
      <div v-if="tab === 'criteria' && projectId" role="tabpanel" class="settings__criteria">
        <ExitCriteriaSettings ref="criteriaPanel" :project-id="projectId" />
      </div>
      <div v-else-if="draft && view" role="tabpanel" class="settings__body">
        <div class="settings__form">
          <AuthEditor v-model="draft" :inherited="NO_INHERIT" project>
            <template #secret>
              <div class="settings__secret">
                <label :for="secretId"
                  >Secret client<span v-if="environment"> · {{ environment }}</span></label
                >
                <input
                  :id="secretId"
                  v-model="secret"
                  type="password"
                  autocomplete="off"
                  :placeholder="
                    view.hasClientSecret ? '•••••••• au coffre' : 'Gardé au coffre du poste'
                  "
                />
              </div>
            </template>
          </AuthEditor>
        </div>
        <aside class="settings__side">
          <section
            v-if="draft.type === 'oauth2'"
            class="settings__card"
            aria-labelledby="token-title"
          >
            <div class="settings__card-head">
              <h3 id="token-title" class="settings__card-title">Jeton</h3>
              <!-- X3 : l'explication derrière un « ? », à droite du titre, ouverte au clavier. -->
              <button
                type="button"
                class="settings__help"
                aria-label="Aide sur le jeton et le secret client"
                :aria-expanded="helpOpen"
                :aria-controls="helpId"
                @click="helpOpen = !helpOpen"
              >
                ?
              </button>
            </div>
            <p v-show="helpOpen" :id="helpId" class="settings__muted settings__small">
              Les valeurs viennent de l'environnement choisi : chaque environnement a son URL, son
              identifiant, son secret et son jeton. Le secret saisi va au coffre de ce poste, jamais
              dans le projet ; le jeton reste sur ce poste et n'apparaît que masqué.
            </p>
            <div class="settings__env-field">
              <label :for="environmentId">Environnement :</label>
              <!-- La pastille et la liste passent ensemble à la ligne si le nom ne tient pas. -->
              <span class="settings__env-choice">
                <span
                  v-if="environmentColor"
                  class="settings__swatch"
                  :style="{ background: environmentColor }"
                  aria-hidden="true"
                />
                <select
                  :id="environmentId"
                  :value="environment ?? ''"
                  :disabled="busy"
                  @change="chooseEnvironment"
                >
                  <option v-for="name in environments" :key="name" :value="name">
                    {{ name }}
                  </option>
                </select>
              </span>
            </div>
            <template v-if="token">
              <p class="settings__strong">
                {{ loginFlow ? "Obtenu par connexion" : "Obtenu automatiquement" }} à
                {{ formatClock(token.obtainedAt) }}
              </p>
              <p v-if="token.expiresAt" class="settings__muted">
                Expire à {{ formatClock(token.expiresAt) }} ; Arnod le renouvelle avant.
              </p>
            </template>
            <p v-else-if="loginFlow" class="settings__muted">
              Pas encore connecté : « Se connecter… » ouvre la page de connexion dans votre
              navigateur.
            </p>
            <p v-else class="settings__muted">
              Aucun jeton pour l'instant : il sera demandé au premier envoi.
            </p>
            <p class="settings__actions">
              <BaseButton :disabled="busy || view.auth.type !== 'oauth2'" @click="renew">
                {{
                  loginFlow
                    ? token
                      ? "Se reconnecter…"
                      : "Se connecter…"
                    : token
                      ? "Renouveler maintenant"
                      : "Obtenir maintenant"
                }}
              </BaseButton>
              <BaseButton v-if="token" variant="link" :disabled="busy" @click="forget">
                Oublier le jeton
              </BaseButton>
            </p>
          </section>
          <section class="settings__card" aria-labelledby="usage-title">
            <h3 id="usage-title" class="settings__card-title">Qui l'utilise</h3>
            <p class="settings__strong">
              {{ countLabel(view.usage.inheriting, "requête l'hérite", "requêtes l'héritent") }}
            </p>
            <p v-if="view.usage.overrides.length > 0" class="settings__muted">
              Remplacée par
              <template v-for="(o, index) in view.usage.overrides" :key="o.label + o.path">
                {{ index === 0 ? "" : index === view.usage.overrides.length - 1 ? " et " : ", "
                }}<span class="settings__override">{{ overrideText(o) }}</span> </template
              >.
            </p>
          </section>
        </aside>
      </div>
      <p v-else class="settings__muted">Chargement des réglages…</p>
    </div>
    <template #footer>
      <p v-if="saveError" class="settings__error" role="alert">{{ saveError }}</p>
      <SaveState
        v-if="tab === 'auth'"
        :state="saveState"
        :error="saveError"
        @retry="autosave.flush()"
      />
      <BaseButton @click="close">Fermer</BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.settings__error {
  flex: 1;
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-danger);
}

.settings {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.settings__tabs {
  display: flex;
  border-bottom: 1px solid var(--color-border);
}

.settings__tab {
  min-height: var(--control-md);
  padding: 0.375rem 0.75rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.settings__tab[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.settings__criteria {
  max-width: 44rem;
}

.settings__tab:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.settings__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 18rem;
  gap: 1.25rem;
}

.settings__form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.settings__secret {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.settings__secret label {
  color: var(--color-muted);
}

.settings__secret input {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

.settings__muted {
  margin: 0;
  color: var(--color-muted);
}

.settings__small {
  font-size: var(--text-small);
}

.settings__side {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.settings__card {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.settings__card-head {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

/* « ? » à droite d'un titre (X3) : cible de 24 px, ouvert au clavier. */
.settings__help {
  display: inline-grid;
  flex: none;
  place-items: center;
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

.settings__help[aria-expanded="true"] {
  border-color: var(--color-border-control);
  color: var(--color-text);
}

.settings__help:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.settings__env-field {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.375rem;
  align-items: center;
  min-width: 0;
}

.settings__env-choice {
  display: flex;
  flex: 1 1 auto;
  gap: 0.375rem;
  align-items: center;
  min-width: 0;
}

.settings__env-field label {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.settings__swatch {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-sm);
}

.settings__env-choice select {
  flex: 1 1 auto;
  min-width: 0;
  min-height: var(--control-sm);
  font-size: var(--text-small);
}

.settings__card-title {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.settings__strong {
  margin: 0;
}

.settings__override {
  font-weight: 600;
  color: var(--color-text);
}

.settings__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.25rem 0 0;
}
</style>
