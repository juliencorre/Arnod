<script setup lang="ts">
/**
 * « Outil de suivi du fabricant » (6.4-f, V7 lot E2) : GitLab, GitHub ou Jira. Les anomalies y
 * créent leur ticket ; statuts et commentaires reviennent dans Arnod. Le cœur vérifie l'accès
 * avec le jeton, le range au coffre (R8) et écrit `recette/outil.yml` ; ce composant ne fait que
 * saisir l'outil, l'adresse, le dépôt et la correspondance des statuts.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { STATUS_LABELS } from "@/lib/anomalies";
import { IpcError } from "@/lib/ipc";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { StatusMapping, TrackerKind } from "@/types/ipc";

const anomalies = useAnomaliesStore();
const hostId = useId();
const projectId = useId();
const userId = useId();
const tokenId = useId();

const project = computed(() => anomalies.trackerDialog);
const view = computed(() => (project.value ? anomalies.trackerOf(project.value) : null));

const kind = ref<TrackerKind>("jira");
const host = ref("");
const repo = ref("");
const user = ref("");
const token = ref("");
const mapping = ref<StatusMapping[]>([]);
const busy = ref(false);
const error = ref<string | null>(null);

const HOSTS: Record<TrackerKind, string> = {
  gitlab: "gitlab.com",
  github: "github.com",
  jira: "",
};

function pick(next: TrackerKind): void {
  kind.value = next;
  const v = view.value;
  const linked = v?.config?.kind === next ? v.config : null;
  host.value = linked?.host ?? HOSTS[next];
  repo.value = linked?.project ?? "";
  user.value = linked?.user ?? "";
  token.value = "";
  const defaults = v?.defaults.find((d) => d.kind === next)?.mapping ?? [];
  mapping.value = (linked?.mapping ?? defaults).map((m) => ({ ...m }));
  error.value = null;
}

watch(
  view,
  (v, before) => {
    if (!v || before) return;
    busy.value = false;
    pick(v.config?.kind ?? "jira");
  },
  { immediate: true },
);

const toolLabel = computed(
  () => view.value?.defaults.find((d) => d.kind === kind.value)?.label ?? "",
);
const linkedHere = computed(() => view.value?.config?.kind === kind.value);

/** « acme/boutique-tests · déjà relié », « non relié ». */
function line(k: TrackerKind): string {
  const c = view.value?.config;
  if (c?.kind !== k) return "non relié";
  const v = view.value;
  if (v?.token === "missing") return `${v.label} · jeton à saisir de nouveau`;
  return `${v?.label ?? ""} · déjà relié`;
}

const tokenHint = computed(() => {
  if (linkedHere.value && view.value?.token !== "missing") {
    return "Laissez vide pour garder le jeton enregistré.";
  }
  return kind.value === "jira"
    ? "Jeton d'API du compte Atlassian ; il va au coffre du système, jamais dans le projet."
    : "Jeton personnel (droits sur les tickets) ; il va au coffre du système, jamais dans le projet.";
});

function close(): void {
  anomalies.trackerDialog = null;
}

async function run(action: () => Promise<unknown>): Promise<void> {
  busy.value = true;
  error.value = null;
  try {
    await action();
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}

function submit(): void {
  const p = project.value;
  if (!p || busy.value) return;
  void run(() =>
    anomalies.saveTracker(
      p,
      {
        kind: kind.value,
        host: host.value,
        project: repo.value,
        user: user.value,
        mapping: mapping.value,
      },
      token.value.trim() === "" ? null : token.value,
    ),
  );
}

function unlink(): void {
  const p = project.value;
  if (p) void run(() => anomalies.unlinkTracker(p));
}

const KINDS: TrackerKind[] = ["gitlab", "github", "jira"];
</script>

<template>
  <BaseDialog
    :open="project !== null && view !== null"
    title="Outil de suivi du fabricant"
    description="Les anomalies créent leur ticket dans cet outil ; ses statuts et commentaires reviennent dans Arnod."
    wide
    @close="close"
  >
    <form v-if="view" id="tracker-dialog" class="trk" novalidate @submit.prevent="submit">
      <div class="trk__kinds" role="radiogroup" aria-label="Outil">
        <label v-for="k in KINDS" :key="k" class="trk__kind" :class="{ 'is-on': kind === k }">
          <input
            type="radio"
            name="tracker-kind"
            :value="k"
            :checked="kind === k"
            @change="pick(k)"
          />
          <span class="trk__name">{{ view.defaults.find((d) => d.kind === k)?.label }}</span>
          <span class="trk__line">{{ line(k) }}</span>
        </label>
      </div>

      <div class="trk__grid">
        <label :for="hostId">Adresse</label>
        <input
          :id="hostId"
          v-model="host"
          type="text"
          autocomplete="off"
          :placeholder="kind === 'jira' ? 'acme.atlassian.net' : HOSTS[kind]"
        />
        <label :for="projectId">{{ kind === "jira" ? "Projet" : "Dépôt" }}</label>
        <input
          :id="projectId"
          v-model="repo"
          type="text"
          autocomplete="off"
          :placeholder="kind === 'jira' ? 'BOUT' : 'acme/boutique-tests'"
        />
        <template v-if="kind === 'jira'">
          <label :for="userId">Compte</label>
          <input
            :id="userId"
            v-model="user"
            type="email"
            autocomplete="off"
            placeholder="adresse du compte qui porte le jeton"
          />
        </template>
        <label :for="tokenId">Jeton</label>
        <span class="trk__token">
          <input
            :id="tokenId"
            v-model="token"
            type="password"
            autocomplete="off"
            :aria-describedby="`${tokenId}-hint`"
          />
          <span :id="`${tokenId}-hint`" class="trk__muted">{{ tokenHint }}</span>
        </span>
      </div>

      <table class="trk__map">
        <thead>
          <tr>
            <th scope="col">Statut dans Arnod</th>
            <th scope="col" aria-hidden="true"></th>
            <th scope="col">Statut dans {{ toolLabel }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in mapping" :key="m.arnod">
            <th scope="row">{{ STATUS_LABELS[m.arnod] }}</th>
            <td class="trk__arrow" aria-hidden="true">⇄</td>
            <td>
              <input
                v-model="m.tracker"
                type="text"
                autocomplete="off"
                :aria-label="`Statut dans ${toolLabel} pour « ${STATUS_LABELS[m.arnod]} »`"
              />
            </td>
          </tr>
        </tbody>
      </table>
      <p class="trk__muted">
        Le rejeu et la clôture restent dans Arnod : clôturer après un rejeu réussi ferme aussi le
        ticket.
      </p>
      <p v-if="view.token === 'session' && linkedHere" class="trk__muted" role="status">
        Le coffre du système est indisponible : le jeton est gardé pour cette session seulement.
      </p>
      <p v-if="error" class="trk__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton v-if="linkedHere" class="trk__unlink" :disabled="busy" @click="unlink">
        Délier
      </BaseButton>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton variant="primary" type="submit" form="tracker-dialog" :disabled="busy">
        {{ busy ? "Vérification…" : "Relier" }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.trk {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.trk__kinds {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.trk__kind {
  display: grid;
  grid-template-columns: auto max-content 1fr;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-md);
  padding: 0.125rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.trk__kind.is-on {
  border-color: var(--color-border-strong);
  background-color: var(--color-accent-soft);
}

.trk__name {
  font-weight: 600;
}

.trk__line,
.trk__muted {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.trk__muted {
  margin: 0;
}

.trk__grid {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 0.5rem 1rem;
}

.trk__grid > label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.trk__token {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.trk__map {
  width: 100%;
  border-collapse: collapse;
}

.trk__map thead th {
  padding: 0 0 0.25rem;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.trk__map tbody th {
  padding: 0.125rem 0;
  font-weight: 400;
  text-align: left;
}

.trk__map td {
  padding: 0.125rem 0;
}

.trk__map input[type="text"] {
  min-height: var(--control-sm);
  padding: 0.125rem 0.5rem;
}

.trk__arrow {
  width: 2rem;
  text-align: center;
  color: var(--color-muted);
}

.trk input[type="text"],
.trk input[type="email"],
.trk input[type="password"] {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.trk input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.trk__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.trk__unlink {
  margin-right: auto;
}
</style>
