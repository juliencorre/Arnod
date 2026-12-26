<script setup lang="ts">
/**
 * Fenêtres des anomalies (V7 lot E1) :
 * - « Nouvelle anomalie » (6.4-a) : tout est prérempli par le cœur depuis le résultat en échec
 *   (contexte d'exécution, attendu et obtenu, pièces jointes) ; on retouche le titre, la version,
 *   la gravité et à qui elle est attribuée. Dans un projet sans version, le produit et sa version
 *   se saisissent là et naissent avec elle. Une anomalie ouverte sur le même échec propose
 *   « Ajouter à ANO-… » (6.4-a bis) ;
 * - une pièce jointe, en lecture ;
 * - le rejeu sur un environnement protégé, à confirmer ;
 * - l'outil de suivi du fabricant (6.4-f, lot E2), et « Créer aussi dans … » de 6.4-a.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import TrackerDialog from "@/components/anomalies/TrackerDialog.vue";
import { attachmentLabel, longDate, SEVERITY_LABELS, STATUS_LABELS } from "@/lib/anomalies";
import { IpcError } from "@/lib/ipc";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { AnomalySeverity, NewAnomalyPlace } from "@/types/ipc";

const anomalies = useAnomaliesStore();
const titleId = useId();
const productId = useId();
const versionId = useId();
const severityId = useId();
const assigneeId = useId();
const ticketId = useId();

const dialog = computed(() => anomalies.dialog);
const proposal = computed(() => dialog.value?.proposal ?? null);
const title = ref("");
/** Version choisie dans la liste. */
const version = ref("");
/** Produit et version à créer, dans un projet sans version ; sinon `null` : la liste. */
const place = ref<NewAnomalyPlace | null>(null);
const severity = ref<AnomalySeverity>("major");
const assignee = ref("");
const withTicket = ref(true);
const busy = ref(false);
const error = ref<string | null>(null);

/** « Jira · BOUT » : l'outil relié au projet, s'il y en a un (6.4-a). */
const tracker = computed(() => {
  const d = dialog.value;
  if (!d) return null;
  const name = anomalies.trackerName(d.projectId);
  const config = anomalies.trackerOf(d.projectId)?.config;
  return name && config ? `${name} · ${config.project}` : null;
});

watch(
  proposal,
  (p) => {
    error.value = null;
    busy.value = false;
    if (!p) return;
    title.value = p.draft.title;
    version.value = p.draft.version;
    place.value = p.newPlace === null ? null : { ...p.newPlace };
    severity.value = p.draft.severity;
    assignee.value = p.draft.assignee;
    withTicket.value = true;
  },
  { immediate: true },
);

const origin = computed(() => proposal.value?.draft.origin ?? null);
const chosen = computed(() => proposal.value?.versions.find((v) => v.version === version.value));
/** « Boutique v3 » : où l'anomalie sera rangée ; vide tant que le produit n'a pas de nom. */
const placeLabel = computed(() => {
  if (place.value === null) return chosen.value?.label;
  const { product, version: number } = place.value;
  return product.trim() === "" ? "" : `${product} ${number}`.trim();
});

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
  const p = proposal.value;
  if (!p || busy.value) return;
  void run(() =>
    anomalies.create(
      {
        ...p.draft,
        title: title.value,
        severity: severity.value,
        assignee: assignee.value,
        product: chosen.value?.product ?? p.draft.product,
        version: version.value,
      },
      tracker.value !== null && withTicket.value,
      place.value,
    ),
  );
}

function addTo(id: string): void {
  const d = dialog.value;
  if (d) void run(() => anomalies.addTo(d.projectId, id, d.path));
}
</script>

<template>
  <BaseDialog
    :open="dialog !== null"
    title="Nouvelle anomalie"
    description="Tout est prérempli depuis l'exécution en échec ; le numéro est attribué à la création."
    wide
    @close="anomalies.dialog = null"
  >
    <form
      v-if="proposal && origin"
      id="anomaly-dialog"
      class="adlg"
      novalidate
      @submit.prevent="submit"
    >
      <p v-if="proposal.existing" class="adlg__existing" role="status">
        <span>
          Déjà signalé : <strong>{{ proposal.existing.id }}</strong> {{ proposal.existing.title }}
        </span>
        <BaseButton :disabled="busy" @click="addTo(proposal.existing.id)">
          Ajouter à {{ proposal.existing.id }}
        </BaseButton>
      </p>
      <p class="adlg__muted">
        ANO-? <span class="adlg__status">{{ STATUS_LABELS.created }}</span>
      </p>
      <div class="adlg__grid">
        <label :for="titleId">Titre</label>
        <input :id="titleId" v-model="title" type="text" autocomplete="off" />
        <template v-if="place">
          <label :for="productId">Produit</label>
          <input
            :id="productId"
            v-model="place.product"
            type="text"
            autocomplete="off"
            :autofocus="proposal.newPlace?.product === ''"
          />
        </template>
        <label :for="versionId">Version</label>
        <span class="adlg__inline">
          <input
            v-if="place"
            :id="versionId"
            v-model="place.version"
            class="adlg__version"
            type="text"
            autocomplete="off"
          />
          <select v-else :id="versionId" v-model="version">
            <option v-for="v in proposal.versions" :key="v.version" :value="v.version">
              {{ v.label }}
            </option>
          </select>
          <span class="adlg__muted">· {{ proposal.draft.environment }}</span>
        </span>
        <label :for="severityId">Gravité</label>
        <select :id="severityId" v-model="severity">
          <option v-for="(label, s) in SEVERITY_LABELS" :key="s" :value="s">{{ label }}</option>
        </select>
        <label :for="assigneeId">Attribuée à</label>
        <input
          :id="assigneeId"
          v-model="assignee"
          type="text"
          autocomplete="off"
          placeholder="Équipe fabricant"
        />
        <template v-if="tracker">
          <span class="adlg__label">Ticket chez le fabricant</span>
          <label class="adlg__ticket" :for="ticketId">
            <input :id="ticketId" v-model="withTicket" type="checkbox" />
            Créer aussi dans {{ tracker }}
          </label>
        </template>
      </div>

      <dl class="adlg__context">
        <dt>Test</dt>
        <dd>{{ origin.name }}</dd>
        <dt>Exécuté le</dt>
        <dd>{{ longDate(origin.executedAt) }}</dd>
        <dt>Environnement</dt>
        <dd>{{ proposal.draft.environment }}</dd>
        <dt>Produit</dt>
        <dd>{{ placeLabel || "—" }}</dd>
        <template v-if="origin.endpoint">
          <dt>Endpoint</dt>
          <dd>
            <span class="adlg__mono">{{ origin.endpoint }}</span>
            <span v-if="origin.contract" class="adlg__muted"> {{ origin.contract }}</span>
          </dd>
        </template>
        <template v-if="origin.requirement">
          <dt>Exigence</dt>
          <dd class="adlg__mono">{{ origin.requirement }}</dd>
        </template>
      </dl>
      <div class="adlg__results">
        <div>
          <p class="adlg__eyebrow">Résultat attendu</p>
          <p v-for="(line, i) in proposal.draft.expected" :key="i" class="adlg__line">
            {{ line }}
          </p>
        </div>
        <div>
          <p class="adlg__eyebrow">Résultat obtenu</p>
          <p v-for="(line, i) in proposal.draft.obtained" :key="i" class="adlg__line">
            {{ line }}
          </p>
        </div>
      </div>
      <p v-if="proposal.attachments.length > 0" class="adlg__files">
        <span v-for="f in proposal.attachments" :key="f">📎 {{ attachmentLabel(f) }}</span>
      </p>
      <p v-if="error" class="adlg__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="anomalies.dialog = null">Annuler</BaseButton>
      <BaseButton
        variant="primary"
        type="submit"
        form="anomaly-dialog"
        :disabled="busy || (place === null && version === '')"
      >
        Créer l'anomalie
      </BaseButton>
    </template>
  </BaseDialog>

  <BaseDialog
    :open="anomalies.attachment !== null"
    :title="anomalies.attachment?.title ?? ''"
    wide
    closable
    @close="anomalies.attachment = null"
  >
    <pre class="adlg__attachment">{{ anomalies.attachment?.text }}</pre>
  </BaseDialog>

  <BaseDialog
    :open="anomalies.confirm !== null"
    title="Rejouer sur un environnement protégé ?"
    description="L'anomalie a été constatée sur un environnement protégé : le rejeu y envoie de vraies requêtes."
    @close="anomalies.confirm = null"
  >
    <template #footer>
      <BaseButton @click="anomalies.confirm = null">Annuler</BaseButton>
      <BaseButton variant="primary" @click="anomalies.confirmReplay()">Rejouer</BaseButton>
    </template>
  </BaseDialog>

  <TrackerDialog />
</template>

<style scoped>
.adlg {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.adlg__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.adlg__status {
  margin-left: 0.25rem;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.adlg__existing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-accent-soft);
}

.adlg__grid {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 0.5rem 1rem;
}

.adlg__grid label,
.adlg__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.adlg__grid .adlg__ticket {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--text-body);
  color: var(--color-text);
}

.adlg__inline {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.adlg__version {
  width: 9rem;
}

.adlg__context {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.25rem 1rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.adlg__context dt {
  color: var(--color-muted);
}

.adlg__context dd {
  margin: 0;
}

.adlg__mono,
.adlg__line {
  font-family: var(--font-mono);
}

.adlg__results {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.adlg__eyebrow {
  margin: 0 0 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.adlg__line {
  margin: 0;
  font-size: var(--text-small);
}

.adlg__files {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.adlg__error {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.adlg__attachment {
  max-height: 60vh;
  margin: 0;
  overflow: auto;
  font-family: var(--editor-font, var(--font-mono));
  font-size: var(--text-small);
  white-space: pre-wrap;
}
</style>
