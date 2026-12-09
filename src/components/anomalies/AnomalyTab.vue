<script setup lang="ts">
/**
 * Une anomalie (6.4-c à e, V7 lot E1) : l'exécution d'origine à gauche (test, date, environnement,
 * produit, endpoint, exigence, attendu et obtenu, pièces jointes), le suivi daté et signé à droite.
 * « Changer le statut ▾ » ne propose jamais « Clôturée » : la clôture passe par « ▶ Rejouer le
 * test » dans le même environnement (R7). Rejeu réussi : le panneau de clôture (6.4-d) ; rejeu en
 * échec : la clôture est refusée, « Réouvrir en correction » (6.4-e).
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import {
  attachmentLabel,
  CAUSE_LABELS,
  CYCLE,
  isOpen,
  longDate,
  nextStatuses,
  RESOLUTION_LABELS,
  SEVERITY_LABELS,
  shortDate,
  STATUS_LABELS,
} from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { AnomalyCause, AnomalyEvent, AnomalyResolutionKind, AnomalyStatus } from "@/types/ipc";

const props = defineProps<{ projectId: string; anomalyId: string }>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const commentId = useId();
const kindId = useId();
const fixedId = useId();
const causeId = useId();
const infoId = useId();

const view = computed(() => anomalies.viewOf(props.projectId, props.anomalyId));
const a = computed(() => view.value?.anomaly ?? null);
const crumbs = computed(() =>
  anomalies.crumbs({ kind: "anomaly", projectId: props.projectId, id: props.anomalyId }),
);
const replaying = computed(() => anomalies.isReplaying(props.projectId, props.anomalyId));

const text = ref("");
const closing = ref(false);
const kind = ref<AnomalyResolutionKind>("fixed");
const fixedIn = ref("");
const cause = ref<AnomalyCause>("code");
const info = ref("");

onMounted(() => {
  guard(() => anomalies.loadAnomaly(props.projectId, props.anomalyId));
  void anomalies.loadTracker(props.projectId).catch(() => undefined);
});

/** Outil du fabricant relié (« Jira »), et le ticket de l'anomalie (6.4-c, lot E2). */
const tracker = computed(() => anomalies.trackerName(props.projectId));
const ticket = computed(() => a.value?.ticket ?? null);
const syncing = computed(() => anomalies.isSyncing(props.projectId, props.anomalyId));
const ticketState = computed(() => {
  const t = ticket.value;
  if (!t || !a.value) return "";
  if (syncing.value) return "synchronisation…";
  if (t.seen < a.value.history.length) return "à synchroniser";
  return t.syncedAt ? "synchronisé" : "";
});

/** « Jira · En cours · synchronisé ». */
const ticketLine = computed(() => {
  const t = ticket.value;
  if (!t) return "";
  return [tracker.value ?? "Ticket", t.status, ticketState.value].filter(Boolean).join(" · ");
});

function createTicket(): void {
  guard(() => anomalies.createTicket(props.projectId, props.anomalyId));
}

function syncTicket(): void {
  void anomalies.sync(props.projectId, props.anomalyId).catch(() => undefined);
}

function openTicket(): void {
  guard(() => anomalies.openTicket(props.projectId, props.anomalyId));
}

// Un nouveau rejeu réussi rouvre le panneau de clôture.
watch(
  () => (view.value?.canClose === true ? view.value.anomaly.replay?.at : null),
  (at) => {
    closing.value = at != null;
  },
  { immediate: true },
);

/** Rang de chaque statut dans le cycle (6.4-c). */
const reached = computed(() => {
  const s = a.value?.status;
  if (!s || s === "rejected") return -1;
  return CYCLE.indexOf(s);
});

const statusItems = computed<MenuItem[]>(() => {
  const status = a.value?.status;
  if (!status) return [];
  return nextStatuses(status).map((s) => ({
    id: s,
    label: s === "inProgress" && !isOpen(status) ? "Rouvrir en correction" : STATUS_LABELS[s],
  }));
});

const origin = computed(() => a.value?.origin ?? null);
/** « Créer une commande · commandes / v2 ». */
const testLine = computed(() => {
  const o = origin.value;
  if (!o) return "";
  const path = o.test ?? o.request;
  const parent = path.split("/").slice(0, -1);
  return parent.length > 0 ? `${o.name} · ${parent.join(" / ")}` : o.name;
});

function eventTitle(e: AnomalyEvent): string {
  switch (e.kind) {
    case "status": {
      const label = e.status ? STATUS_LABELS[e.status] : "Statut";
      // La clôture dit la version corrigée sur sa ligne ; un autre statut cite son commentaire.
      return e.status === "closed" && e.text ? `${label} · ${e.text}` : label;
    }
    case "comment":
      return "Commentaire";
    case "occurrence":
      return "Constatée à nouveau";
    default:
      return e.text;
  }
}

function eventQuote(e: AnomalyEvent): string | null {
  if (e.text === "" || e.kind === "created" || e.kind === "replay") return null;
  if (e.kind === "status" && e.status === "closed") return null;
  return `« ${e.text} »`;
}

function setStatus(status: string): void {
  const comment = text.value;
  guard(async () => {
    await anomalies.setStatus(props.projectId, props.anomalyId, status as AnomalyStatus, comment);
    text.value = "";
  });
}

function addComment(): void {
  if (text.value.trim() === "") return;
  guard(async () => {
    await anomalies.comment(props.projectId, props.anomalyId, text.value);
    text.value = "";
  });
}

function onCommentKey(event: KeyboardEvent): void {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    addComment();
  }
}

function closeAnomaly(): void {
  guard(() =>
    anomalies.close(props.projectId, props.anomalyId, {
      kind: kind.value,
      fixedIn: fixedIn.value,
      cause: cause.value,
      info: info.value,
    }),
  );
}
</script>

<template>
  <div class="ano">
    <p class="ano__crumbs">{{ crumbs.join(" / ") }}</p>
    <template v-if="view && a && origin">
      <header class="ano__head">
        <h2 class="ano__title">
          <span class="ano__id">{{ a.id }}</span>
          {{ a.title }}
        </h2>
        <p class="ano__facts">
          <span class="ano__status" :class="`ano__status--${a.status}`">
            {{ STATUS_LABELS[a.status] }}
          </span>
          <span>{{ view.productName }} {{ view.versionNumber }} · {{ a.environment }}</span>
          <span :class="`ano__severity--${a.severity}`">{{ SEVERITY_LABELS[a.severity] }}</span>
          <span v-if="a.assignee" class="ano__muted">→ {{ a.assignee }}</span>
          <span v-if="ticket" class="ano__ticket">
            <button
              type="button"
              class="ano__ticket-key"
              :title="`Ouvrir ${ticket.key} dans le navigateur`"
              @click="openTicket"
            >
              {{ ticket.key }}
            </button>
            <span class="ano__muted">{{ ticketLine }}</span>
            <BaseButton v-if="tracker" :disabled="syncing" @click="syncTicket">
              Synchroniser
            </BaseButton>
          </span>
          <BaseButton v-else-if="tracker" :disabled="syncing" @click="createTicket">
            Créer le ticket dans {{ tracker }}
          </BaseButton>
        </p>
      </header>

      <ol class="ano__cycle" aria-label="Cycle de l'anomalie">
        <li
          v-for="(s, i) in CYCLE"
          :key="s"
          class="ano__step"
          :class="{ 'ano__step--done': i < reached, 'ano__step--now': i === reached }"
          :aria-current="i === reached ? 'step' : undefined"
        >
          {{ STATUS_LABELS[s] }}
        </li>
        <li v-if="a.status === 'rejected'" class="ano__step ano__step--now" aria-current="step">
          Rejetée
        </li>
      </ol>

      <div class="ano__columns">
        <section class="ano__origin" aria-labelledby="ano-origin">
          <h3 id="ano-origin" class="ano__subtitle">Exécution d'origine</h3>
          <dl class="ano__dl">
            <dt>Test</dt>
            <dd>{{ testLine }}</dd>
            <dt>Exécuté le</dt>
            <dd>{{ longDate(origin.executedAt) }}</dd>
            <dt>Environnement</dt>
            <dd>{{ a.environment }}</dd>
            <dt>Produit</dt>
            <dd>{{ view.productName }} {{ view.versionNumber }}</dd>
            <template v-if="origin.endpoint">
              <dt>Endpoint</dt>
              <dd>
                <span class="ano__mono">{{ origin.endpoint }}</span>
                <span v-if="origin.contract" class="ano__muted">{{ origin.contract }}</span>
              </dd>
            </template>
            <template v-if="origin.requirement">
              <dt>Exigence</dt>
              <dd>
                <span class="ano__mono">{{ origin.requirement }}</span>
                <span v-if="view.requirementTitle" class="ano__muted">
                  {{ view.requirementTitle }}
                </span>
              </dd>
            </template>
          </dl>
          <div class="ano__results">
            <div>
              <p class="ano__eyebrow">Résultat attendu</p>
              <p v-for="(line, i) in a.expected" :key="i" class="ano__line">{{ line }}</p>
            </div>
            <div>
              <p class="ano__eyebrow">Résultat obtenu</p>
              <p v-for="(line, i) in a.obtained" :key="i" class="ano__line ano__line--ko">
                {{ line }}
              </p>
            </div>
          </div>
          <ul v-if="a.attachments.length > 0" class="ano__files" aria-label="Pièces jointes">
            <li v-for="f in a.attachments" :key="f">
              <button
                type="button"
                class="ano__file"
                @click="
                  guard(() => anomalies.showAttachment(projectId, a!.id, f, attachmentLabel(f)))
                "
              >
                📎 {{ attachmentLabel(f) }}
              </button>
            </li>
          </ul>
        </section>

        <section class="ano__follow" aria-labelledby="ano-follow">
          <h3 id="ano-follow" class="ano__subtitle">Suivi</h3>
          <ol class="ano__history">
            <li v-for="(e, i) in a.history" :key="i" class="ano__event">
              <span
                class="ano__event-title"
                :class="{
                  'ano__event-title--ok': e.kind === 'replay' && e.passed === true,
                  'ano__event-title--ko': e.kind === 'replay' && e.passed === false,
                }"
              >
                {{ eventTitle(e) }}
              </span>
              <span class="ano__muted">{{ e.by }} · {{ shortDate(e.at) }}</span>
              <span v-if="eventQuote(e)" class="ano__quote">{{ eventQuote(e) }}</span>
            </li>
          </ol>
          <label :for="commentId" class="visually-hidden">Ajouter un commentaire</label>
          <textarea
            :id="commentId"
            v-model="text"
            class="ano__comment"
            rows="2"
            placeholder="Ajouter un commentaire…"
            @keydown="onCommentKey"
          />
          <div class="ano__actions">
            <BaseButton :disabled="text.trim() === ''" @click="addComment">Commenter</BaseButton>
            <BaseMenu :items="statusItems" label="Changer le statut" @select="setStatus">
              <template #trigger="{ attrs }">
                <BaseButton v-bind="attrs">Changer le statut ▾</BaseButton>
              </template>
            </BaseMenu>
            <BaseButton
              v-if="isOpen(a.status)"
              :disabled="replaying"
              @click="guard(() => anomalies.replay(projectId, a!.id))"
            >
              {{ replaying ? "Rejeu en cours…" : "▶ Rejouer le test" }}
            </BaseButton>
          </div>
          <p class="ano__muted">
            La clôture passe par un rejeu réussi du test, dans le même environnement.
          </p>
        </section>
      </div>

      <section
        v-if="a.replay && !a.replay.passed && isOpen(a.status)"
        class="ano__failed"
        role="status"
      >
        <span class="ano__failed-title">✗ Rejeu en échec</span>
        <span>{{ a.replay.checks.join(" · ") }} · la clôture est refusée</span>
        <BaseButton
          v-if="a.status !== 'inProgress'"
          @click="guard(() => anomalies.setStatus(projectId, a!.id, 'inProgress'))"
        >
          Réouvrir en correction
        </BaseButton>
      </section>

      <form
        v-if="view.canClose && closing && a.replay"
        class="ano__close"
        :aria-label="`Clôturer ${a.id}`"
        @submit.prevent="closeAnomaly"
      >
        <h3 class="ano__subtitle">
          Clôturer {{ a.id }}
          <span class="ano__muted">Le rejeu réussi est joint à la clôture.</span>
        </h3>
        <p class="ano__passed">
          <strong>✓ Rejeu réussi · {{ longDate(a.replay.at) }}</strong>
          <span v-if="a.replay.checks.length > 0">{{ a.replay.checks.join(" · ") }}</span>
          <span class="ano__muted">
            {{ a.environment }} · {{ view.productName }} {{ view.versionNumber }}
          </span>
        </p>
        <div class="ano__form">
          <label :for="kindId">Résolution</label>
          <select :id="kindId" v-model="kind">
            <option v-for="(label, k) in RESOLUTION_LABELS" :key="k" :value="k">
              {{ label }}
            </option>
          </select>
          <label :for="fixedId">Corrigée en</label>
          <input
            :id="fixedId"
            v-model="fixedIn"
            type="text"
            autocomplete="off"
            :placeholder="`${view.productName} ${view.versionNumber} · livraison 3.0.4`"
          />
          <label :for="causeId">Cause</label>
          <select :id="causeId" v-model="cause">
            <option v-for="(label, c) in CAUSE_LABELS" :key="c" :value="c">{{ label }}</option>
          </select>
          <label :for="infoId">Informations de résolution</label>
          <textarea :id="infoId" v-model="info" rows="3" />
        </div>
        <div class="ano__actions ano__actions--end">
          <BaseButton @click="closing = false">Annuler</BaseButton>
          <BaseButton variant="primary" type="submit">Clôturer l'anomalie</BaseButton>
        </div>
      </form>

      <p v-if="a.resolution" class="ano__resolved">
        <strong>{{
          a.resolution.fixedIn
            ? `${RESOLUTION_LABELS[a.resolution.kind]} en ${a.resolution.fixedIn}`
            : RESOLUTION_LABELS[a.resolution.kind]
        }}</strong>
        <span class="ano__muted">· {{ CAUSE_LABELS[a.resolution.cause] }}</span>
        <span v-if="a.resolution.info" class="ano__quote">{{ a.resolution.info }}</span>
      </p>
    </template>
  </div>
</template>

<style scoped>
.ano {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.ano__crumbs,
.ano__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.ano__ticket {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.ano__ticket-key {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: 600 var(--text-body) / 1.4 var(--font-mono);
  color: var(--color-link);
  text-decoration: underline;
  background: none;
  cursor: pointer;
}

.ano__ticket-key:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.ano__head {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.ano__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.ano__id,
.ano__mono {
  font-family: var(--font-mono);
}

.ano__id {
  color: var(--color-muted);
}

.ano__facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin: 0;
}

.ano__status {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.ano__status--created,
.ano__status--acknowledged {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.ano__status--inProgress,
.ano__status--toVerify {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.ano__status--closed {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.ano__severity--blocking,
.ano__severity--major {
  color: var(--color-danger);
}

.ano__cycle {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
}

.ano__step {
  flex: 1;
  min-width: 7rem;
  padding: 0.25rem 0.5rem;
  border-top: 3px solid var(--color-border);
  color: var(--color-muted);
}

.ano__step--done {
  border-top-color: var(--color-success);
  color: var(--color-text);
}

.ano__step--now {
  border-top-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.ano__columns {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 1.5rem;
}

.ano__origin,
.ano__follow {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.ano__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.ano__dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.375rem 1rem;
  margin: 0;
}

.ano__dl dt {
  color: var(--color-muted);
}

.ano__dl dd {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

.ano__results {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.ano__eyebrow {
  margin: 0 0 0.25rem;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ano__line {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.ano__line--ko:first-of-type {
  color: var(--color-danger);
}

.ano__files {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ano__file {
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.ano__file:hover {
  background: var(--tree-hover);
}

.ano__file:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.ano__history {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  margin: 0;
  padding: 0 0 0 0.75rem;
  border-left: 1px solid var(--color-border);
  list-style: none;
}

.ano__event {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.ano__event-title {
  font-weight: 600;
}

.ano__event-title--ok {
  color: var(--color-success);
}

.ano__event-title--ko {
  color: var(--color-danger);
}

.ano__quote {
  font-size: var(--text-small);
  font-style: italic;
}

.ano__comment {
  resize: vertical;
}

.ano__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ano__actions--end {
  justify-content: flex-end;
}

.ano__failed {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-danger-soft);
}

.ano__failed-title {
  font-weight: 600;
  color: var(--color-danger);
}

.ano__close {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.ano__passed {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background-color: var(--color-success-soft);
}

.ano__passed strong {
  font-weight: 600;
  color: var(--color-success);
}

.ano__form {
  display: grid;
  grid-template-columns: max-content minmax(0, 24rem);
  align-items: center;
  gap: 0.5rem 1rem;
}

.ano__form label {
  color: var(--color-muted);
}

.ano__resolved {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

.ano__comment,
.ano__form input,
.ano__form textarea {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.ano__comment:focus-visible,
.ano__form input:focus-visible,
.ano__form textarea:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
