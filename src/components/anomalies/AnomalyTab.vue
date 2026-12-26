<script setup lang="ts">
/**
 * Une anomalie (6.4-c à e, V7 lot E1), sous la barre commune : son identifiant, son titre et son
 * statut. À gauche, où elle en est et l'exécution d'origine (test, date, endpoint, exigence, attendu
 * et obtenu, pièces jointes) ; à droite, le suivi daté et signé, et le commentaire.
 *
 * « Changer le statut ▾ » ne propose jamais « Clôturée » : la clôture passe par « ▶ Rejouer le
 * test » dans le même environnement (R7). Rejeu réussi : la fenêtre de clôture s'ouvre (6.4-d), et
 * « Clôturer… » reste l'action principale ; rejeu en échec : la page le dit et propose « Réouvrir en
 * correction » (6.4-e). Le ticket du fabricant est sous « ⋯ ».
 */
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import AnomalyCloseDialog from "@/components/anomalies/AnomalyCloseDialog.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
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
  STATUS_TONES,
} from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { AnomalyEvent, AnomalyStatus } from "@/types/ipc";

const props = defineProps<{ projectId: string; anomalyId: string }>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const ids = { title: useId(), origin: useId(), follow: useId(), comment: useId() };
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, 44);

const view = computed(() => anomalies.viewOf(props.projectId, props.anomalyId));
const a = computed(() => view.value?.anomaly ?? null);
const origin = computed(() => a.value?.origin ?? null);

onMounted(() => {
  guard(() => anomalies.loadAnomaly(props.projectId, props.anomalyId));
  void anomalies.loadTracker(props.projectId).catch(() => undefined);
});

// --- Rejeu et clôture (R7) ----------------------------------------------------------------------

const replaying = computed(() => anomalies.isReplaying(props.projectId, props.anomalyId));
const canClose = computed(() => view.value?.canClose === true);
const closing = ref(false);
/** Rejeu lancé d'ici : sa réussite propose aussitôt la clôture. */
const replayed = ref(false);

function replay(): void {
  replayed.value = true;
  guard(() => anomalies.replay(props.projectId, props.anomalyId));
}

watch(
  () => (canClose.value ? a.value?.replay?.at : undefined),
  (at) => {
    closing.value = at !== undefined && replayed.value;
    if (at !== undefined) replayed.value = false;
  },
);

// --- Barre --------------------------------------------------------------------------------------

const crumbs = computed(() => [
  pageCrumbs.ofPage("Anomalies", {
    kind: "anomalies",
    projectId: props.projectId,
    version: a.value?.version ?? null,
    environment: null,
  }),
]);

const statusItems = computed<MenuItem[]>(() => {
  const status = a.value?.status;
  if (!status) return [];
  return nextStatuses(status).map((s) => ({
    id: s,
    label: s === "inProgress" && !isOpen(status) ? "Rouvrir en correction" : STATUS_LABELS[s],
  }));
});

/** Outil du fabricant relié (« Jira »), et le ticket de l'anomalie (6.4-c, lot E2). */
const tracker = computed(() => anomalies.trackerName(props.projectId));
const ticket = computed(() => a.value?.ticket ?? null);
const syncing = computed(() => anomalies.isSyncing(props.projectId, props.anomalyId));

const menu = computed<MenuItem[]>(() => [
  ...(canClose.value
    ? [{ id: "replay", label: "Rejouer le test", disabled: replaying.value }]
    : []),
  ...(ticket.value
    ? [{ id: "ticket", label: `Ouvrir ${ticket.value.key}`, hint: "dans le navigateur" }]
    : []),
  ...(tracker.value
    ? [
        ticket.value
          ? { id: "sync", label: "Synchroniser", disabled: syncing.value }
          : {
              id: "create",
              label: `Créer le ticket dans ${tracker.value}`,
              disabled: syncing.value,
            },
      ]
    : []),
]);

function onMenu(id: string): void {
  if (id === "replay") replay();
  else if (id === "ticket") openTicket();
  else if (id === "create") guard(() => anomalies.createTicket(props.projectId, props.anomalyId));
  else void anomalies.sync(props.projectId, props.anomalyId).catch(() => undefined);
}

function openTicket(): void {
  guard(() => anomalies.openTicket(props.projectId, props.anomalyId));
}

/** « Jira · En cours · synchronisé ». */
const ticketLine = computed(() => {
  const t = ticket.value;
  if (!t || !a.value) return "";
  const behind = t.seen < a.value.history.length;
  const state = syncing.value
    ? "synchronisation…"
    : behind
      ? "à synchroniser"
      : t.syncedAt
        ? "synchronisé"
        : "";
  return [tracker.value ?? "Ticket", t.status, state].filter(Boolean).join(" · ");
});

// --- Où elle en est -----------------------------------------------------------------------------

/** Rang de chaque statut dans le cycle (6.4-c). */
const reached = computed(() => {
  const s = a.value?.status;
  if (!s || s === "rejected") return -1;
  return CYCLE.indexOf(s);
});

/** « Corrigée en Boutique v3 · livraison 3.0.4 · Défaut de code ». */
const resolutionLine = computed(() => {
  const r = a.value?.resolution;
  if (!r) return "";
  const kind = RESOLUTION_LABELS[r.kind];
  return `${r.fixedIn ? `${kind} en ${r.fixedIn}` : kind} · ${CAUSE_LABELS[r.cause]}`;
});

/** « Créer une commande · commandes / v2 ». */
const testLine = computed(() => {
  const o = origin.value;
  if (!o) return "";
  const path = o.test ?? o.request;
  const parent = path.split("/").slice(0, -1);
  return parent.length > 0 ? `${o.name} · ${parent.join(" / ")}` : o.name;
});

// --- Suivi --------------------------------------------------------------------------------------

const text = ref("");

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

/** Le commentaire saisi accompagne le statut. */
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

function showAttachment(name: string): void {
  guard(() =>
    anomalies.showAttachment(props.projectId, props.anomalyId, name, attachmentLabel(name)),
  );
}
</script>

<template>
  <section ref="root" class="page ano" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      :title="a?.title ?? ''"
      :code="anomalyId"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions sur ${anomalyId}`"
      help-label="Aide sur le suivi d'une anomalie"
      @menu="onMenu"
    >
      <template v-if="a" #facts>
        <StateTag :label="STATUS_LABELS[a.status]" :tone="STATUS_TONES[a.status]" />
      </template>
      <template v-if="a" #actions>
        <MenuButton label="Changer le statut" :items="statusItems" @select="setStatus" />
      </template>
      <template #help>
        <p>La clôture passe par un rejeu réussi du test, dans le même environnement.</p>
        <p>Un commentaire écrit avant de changer le statut l'accompagne.</p>
      </template>
      <template v-if="a && isOpen(a.status)" #main>
        <BaseButton v-if="canClose" variant="primary" @click="closing = true">Clôturer…</BaseButton>
        <BaseButton v-else variant="primary" :disabled="replaying" @click="replay">
          {{ replaying ? "Rejeu en cours…" : "▶ Rejouer le test" }}
        </BaseButton>
      </template>
    </PageBar>

    <div v-if="view && a && origin" class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div class="page__body">
        <div
          v-if="a.replay && !a.replay.passed && isOpen(a.status)"
          class="page__notice page__notice--ko ano__failed"
          role="status"
        >
          <span>
            <strong class="ano__ko">✗ Rejeu en échec</strong> · {{ a.replay.checks.join(" · ") }} ·
            la clôture est refusée
          </span>
          <BaseButton v-if="a.status !== 'inProgress'" @click="setStatus('inProgress')">
            Réouvrir en correction
          </BaseButton>
        </div>

        <dl class="page__facts">
          <div>
            <dt>Produit</dt>
            <dd>
              {{ view.productName }} <span class="page__chip">{{ view.versionNumber }}</span>
            </dd>
          </div>
          <div>
            <dt>Environnement</dt>
            <dd>{{ a.environment }}</dd>
          </div>
          <div>
            <dt>Gravité</dt>
            <dd :class="{ ano__ko: a.severity !== 'minor' }">{{ SEVERITY_LABELS[a.severity] }}</dd>
          </div>
          <div v-if="a.assignee">
            <dt>Attribuée à</dt>
            <dd>{{ a.assignee }}</dd>
          </div>
          <div v-if="ticket" class="ano__ticket">
            <dt>Ticket</dt>
            <dd>
              <button
                type="button"
                class="link ano__mono"
                :title="`Ouvrir ${ticket.key} dans le navigateur`"
                @click="openTicket"
              >
                {{ ticket.key }}
              </button>
              <span class="ano__quiet">{{ ticketLine }}</span>
            </dd>
          </div>
          <div v-if="a.resolution" class="ano__resolved">
            <dt>Résolution</dt>
            <dd>{{ resolutionLine }}</dd>
          </div>
        </dl>
        <p v-if="a.resolution?.info" class="page__muted">{{ a.resolution.info }}</p>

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

        <h3 :id="ids.origin" class="page__part">Exécution d'origine</h3>
        <dl class="page__card ano__origin" :aria-labelledby="ids.origin">
          <div>
            <dt>Test</dt>
            <dd>{{ testLine }}</dd>
          </div>
          <div>
            <dt>Exécuté le</dt>
            <dd>{{ longDate(origin.executedAt) }}</dd>
          </div>
          <div v-if="origin.endpoint">
            <dt>Endpoint</dt>
            <dd>
              <span class="ano__mono">{{ origin.endpoint }}</span>
              <span v-if="origin.contract" class="page__chip">{{ origin.contract }}</span>
            </dd>
          </div>
          <div v-if="origin.requirement">
            <dt>Exigence</dt>
            <dd>
              <span class="page__chip">{{ origin.requirement }}</span>
              {{ view.requirementTitle }}
            </dd>
          </div>
        </dl>
        <div class="ano__results">
          <section class="page__card">
            <h4 class="page__head">Résultat attendu</h4>
            <p v-for="(line, i) in a.expected" :key="i" class="ano__line">{{ line }}</p>
          </section>
          <section class="page__card">
            <h4 class="page__head">Résultat obtenu</h4>
            <p
              v-for="(line, i) in a.obtained"
              :key="i"
              class="ano__line"
              :class="{ ano__ko: !line.endsWith('✓') }"
            >
              {{ line }}
            </p>
          </section>
        </div>
        <ul v-if="a.attachments.length > 0" class="ano__files" aria-label="Pièces jointes">
          <li v-for="f in a.attachments" :key="f">
            <BaseButton small @click="showAttachment(f)">📎 {{ attachmentLabel(f) }}</BaseButton>
          </li>
        </ul>
      </div>

      <aside class="page__side" :aria-labelledby="ids.follow">
        <h3 :id="ids.follow" class="page__part">Suivi</h3>
        <ol class="ano__history">
          <li v-for="(e, i) in a.history" :key="i" class="ano__event">
            <strong
              :class="{
                ano__ok: e.kind === 'replay' && e.passed === true,
                ano__ko: e.kind === 'replay' && e.passed === false,
              }"
              >{{ eventTitle(e) }}</strong
            >
            <span class="ano__quiet">{{ e.by }} · {{ shortDate(e.at) }}</span>
            <span v-if="eventQuote(e)" class="ano__quote">{{ eventQuote(e) }}</span>
          </li>
        </ol>
        <label :for="ids.comment" class="visually-hidden">Ajouter un commentaire</label>
        <textarea
          :id="ids.comment"
          v-model="text"
          class="ano__comment"
          rows="2"
          placeholder="Ajouter un commentaire…"
          @keydown="onCommentKey"
        />
        <BaseButton v-if="text.trim() !== ''" class="ano__send" @click="addComment"
          >Commenter</BaseButton
        >
      </aside>
    </div>

    <AnomalyCloseDialog
      v-if="view && canClose"
      :project-id="projectId"
      :open="closing"
      :view="view"
      @close="closing = false"
    />
  </section>
</template>

<style scoped>
.ano__quiet,
.ano__quote {
  font-size: var(--text-small);
}

.ano__quiet {
  color: var(--color-muted);
}

.ano__mono,
.ano__line {
  font-family: var(--font-mono);
}

.ano__ok {
  color: var(--color-success);
}

.ano__ko {
  color: var(--color-danger);
}

.ano__ticket dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 0.5rem;
}

/* Le cycle : une étape par trait, celles passées en vert, celle du moment en accent. */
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
  padding: 0.25rem 0;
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

.ano__origin {
  margin: 0;
}

.ano__origin > div {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  gap: 0.5rem;
  align-items: center;
  min-height: var(--control-md);
  padding: 0.25rem 1rem;
}

.ano__origin > div + div {
  border-top: 1px solid var(--color-border);
}

.ano__origin dt {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.ano__origin dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  margin: 0;
}

.ano__results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}

.ano__line {
  margin: 0;
  padding: 0.25rem 1rem;
  font-size: var(--text-small);
  overflow-wrap: anywhere;
}

.ano__files {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ano__history {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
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

.ano__event strong {
  font-weight: 600;
}

.ano__quote {
  font-style: italic;
}

.ano__comment {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

.ano__send {
  align-self: flex-end;
}
</style>
