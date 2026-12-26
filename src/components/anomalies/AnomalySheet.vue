<script setup lang="ts">
/**
 * Ce que l'on sait d'une anomalie (6.4-b, 6.4-c) : le rejeu qui a échoué (6.4-e), où elle a été vue,
 * où elle en est de son cycle, puis l'exécution d'origine, avec ce que le test attendait, ce qu'il a
 * obtenu et les pièces jointes. Le même contenu dans son onglet et à droite de la liste.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  attachmentLabel,
  CAUSE_LABELS,
  CYCLE,
  isOpen,
  longDate,
  RESOLUTION_LABELS,
  SEVERITY_LABELS,
  STATUS_LABELS,
} from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useRequirementsStore } from "@/stores/requirements";
import type { AnomalyView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  view: AnomalyView;
  /** Titre de l'exécution d'origine ; ceux de ses deux blocs sont un niveau dessous. */
  level: "h3" | "h4";
}>();
const emit = defineEmits<{ reopen: [] }>();

const anomalies = useAnomaliesStore();
const requirements = useRequirementsStore();
const guard = useGuard();
const originId = useId();

const a = computed(() => props.view.anomaly);
const origin = computed(() => a.value.origin);
const blockLevel = computed(() => (props.level === "h3" ? "h4" : "h5"));

/** Où est rangé le test, et quand il a été joué : « commandes / v2 · 06/11/2026 à 10:05:12 ». */
const originLine = computed(() => {
  const { test, request, executedAt } = origin.value;
  const folder = (test ?? request).split("/").slice(0, -1).join(" / ");
  return [folder, longDate(executedAt)].filter(Boolean).join(" · ");
});

/** Rang du statut dans le cycle (6.4-c) ; -1 : rejetée, elle en est sortie. */
const reached = computed(() => CYCLE.indexOf(a.value.status));

/** « Corrigée en Boutique v3 · livraison 3.0.4 · Défaut de code ». */
const resolutionLine = computed(() => {
  const r = a.value.resolution;
  if (!r) return "";
  const kind = RESOLUTION_LABELS[r.kind];
  return `${r.fixedIn ? `${kind} en ${r.fixedIn}` : kind} · ${CAUSE_LABELS[r.cause]}`;
});

// --- Ticket du fabricant (lot E2) ----------------------------------------------------------------

const ticket = computed(() => a.value.ticket ?? null);

/** « Jira · En cours · synchronisé ». */
const ticketLine = computed(() => {
  const t = ticket.value;
  if (!t) return "";
  const behind = t.seen < a.value.history.length;
  const state = anomalies.isSyncing(props.projectId, a.value.id)
    ? "synchronisation…"
    : behind
      ? "à synchroniser"
      : t.syncedAt
        ? "synchronisé"
        : "";
  return [anomalies.trackerName(props.projectId) ?? "Ticket", t.status, state]
    .filter(Boolean)
    .join(" · ");
});
</script>

<template>
  <div class="anosheet">
    <div
      v-if="a.replay && !a.replay.passed && isOpen(a.status)"
      class="page__notice page__notice--ko anosheet__failed"
      role="status"
    >
      <span>
        <strong class="anosheet__ko">✕ Rejeu en échec</strong> · {{ a.replay.checks.join(" · ") }} ·
        la clôture est refusée
      </span>
      <BaseButton v-if="a.status !== 'inProgress'" @click="emit('reopen')">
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
        <dd :class="{ anosheet__severity: a.severity !== 'minor' }">
          {{ SEVERITY_LABELS[a.severity] }}
        </dd>
      </div>
      <div v-if="a.assignee">
        <dt>Attribuée à</dt>
        <dd>{{ a.assignee }}</dd>
      </div>
      <div v-if="ticket" class="anosheet__ticket">
        <dt>Ticket</dt>
        <dd>
          <button
            type="button"
            class="link anosheet__mono"
            :title="`Ouvrir ${ticket.key} dans le navigateur`"
            @click="guard(() => anomalies.openTicket(projectId, a.id))"
          >
            {{ ticket.key }}
          </button>
          {{ " " }}
          <span class="anosheet__quiet">{{ ticketLine }}</span>
        </dd>
      </div>
      <div v-if="a.resolution" class="anosheet__resolved">
        <dt>Résolution</dt>
        <dd>{{ resolutionLine }}</dd>
      </div>
    </dl>
    <p v-if="a.resolution?.info" class="page__muted">{{ a.resolution.info }}</p>

    <ol class="anosheet__cycle" aria-label="Cycle de l'anomalie">
      <li
        v-for="(s, i) in CYCLE"
        :key="s"
        class="anosheet__step"
        :class="{ 'anosheet__step--done': i < reached, 'anosheet__step--now': i === reached }"
        :aria-current="i === reached ? 'step' : undefined"
      >
        {{ STATUS_LABELS[s] }}
      </li>
      <li
        v-if="a.status === 'rejected'"
        class="anosheet__step anosheet__step--now"
        aria-current="step"
      >
        {{ STATUS_LABELS.rejected }}
      </li>
    </ol>

    <section class="anosheet__origin" :aria-labelledby="originId">
      <component :is="level" :id="originId" class="page__part">Exécution d'origine</component>
      <dl class="page__rows">
        <div>
          <dt>Test</dt>
          <dd>
            {{ origin.name }}
            <span class="anosheet__quiet"> · {{ originLine }}</span>
          </dd>
        </div>
        <div v-if="origin.endpoint">
          <dt>Endpoint</dt>
          <dd>
            <span class="anosheet__mono">{{ origin.endpoint }}</span>
            {{ " " }}
            <span v-if="origin.contract" class="page__chip">{{ origin.contract }}</span>
          </dd>
        </div>
        <div v-if="origin.requirement">
          <dt>Exigence</dt>
          <dd>
            <button
              v-if="view.requirementTitle"
              type="button"
              class="link anosheet__mono"
              :title="`Ouvrir ${origin.requirement}`"
              @click="
                guard(() => requirements.openRequirement(projectId, origin.requirement ?? ''))
              "
            >
              {{ origin.requirement }}
            </button>
            <span v-else class="anosheet__mono">{{ origin.requirement }}</span>
            {{ view.requirementTitle }}
          </dd>
        </div>
      </dl>
      <div class="anosheet__results">
        <section class="page__card">
          <component :is="blockLevel" class="page__head">Attendu</component>
          <p v-for="(line, i) in a.expected" :key="i" class="anosheet__line">{{ line }}</p>
        </section>
        <section class="page__card">
          <component :is="blockLevel" class="page__head">Obtenu</component>
          <p
            v-for="(line, i) in a.obtained"
            :key="i"
            class="anosheet__line"
            :class="{ anosheet__ko: !line.endsWith('✓') }"
          >
            {{ line }}
          </p>
        </section>
      </div>
      <ul v-if="a.attachments.length > 0" class="anosheet__files" aria-label="Pièces jointes">
        <li v-for="name in a.attachments" :key="name">
          <BaseButton
            small
            @click="
              guard(() => anomalies.showAttachment(projectId, a.id, name, attachmentLabel(name)))
            "
            >{{ attachmentLabel(name) }}</BaseButton
          >
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.anosheet {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.anosheet__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.anosheet__mono,
.anosheet__line {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.anosheet__ko {
  color: var(--color-danger);
}

.anosheet__severity {
  font-weight: 600;
  color: var(--color-danger);
}

/* Le cycle : une étape par trait, celles passées en vert, celle du moment en accent. */
.anosheet__cycle {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
}

.anosheet__step {
  flex: 1;
  min-width: 7rem;
  padding: 0.25rem 0;
  border-top: 3px solid var(--color-border);
  color: var(--color-muted);
}

.anosheet__step--done {
  border-top-color: var(--color-success);
  color: var(--color-text);
}

.anosheet__step--now {
  border-top-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.anosheet__origin {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.anosheet__results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: 0.75rem;
}

.anosheet__line {
  margin: 0;
  padding: 0.25rem 1rem;
  overflow-wrap: anywhere;
}

.anosheet__files {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
