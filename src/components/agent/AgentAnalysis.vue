<script setup lang="ts">
/**
 * Analyse d'un échec par l'agent (4.10-d, AG3), sur le côté droit du run : « Analyser avec
 * l'agent » sur une ligne en échec, puis la cause probable, sa confiance, attendu et obtenu,
 * l'historique compté par le cœur et les actions qui suivent (anomalie, assertion corrigée,
 * relance). La carte dit ce qui est parti chez Claude (R1) ; un échec de l'agent est dit en
 * clair (R3).
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { CATEGORY_LABELS, CONFIDENCE_LABELS } from "@/lib/agent";
import { useAgentStore } from "@/stores/agent";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useWorkbenchStore } from "@/stores/workbench";
import type { AnalysisSuggestion } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();

const agent = useAgentStore();
const anomalies = useAnomaliesStore();
const workbench = useWorkbenchStore();
const guard = useGuard();

const state = computed(() => agent.analysisOf(props.projectId, props.path));
const analysis = computed(() => state.value?.analysis ?? null);

function run(s: AnalysisSuggestion): void {
  if (s.kind === "anomaly") guard(() => anomalies.startCreate(props.projectId, props.path));
  else if (s.kind === "rerun") guard(() => workbench.retryFailures(props.projectId));
  else if (s.assertion)
    guard(() => agent.fixAssertion(props.projectId, props.path, s.assertion as never));
}

function label(s: AnalysisSuggestion): string {
  if (s.label !== "") return s.label;
  if (s.kind === "anomaly") return "Créer une anomalie";
  if (s.kind === "rerun") return "Relancer";
  return "Corriger l'assertion";
}
</script>

<template>
  <div class="ana">
    <BaseButton
      v-if="!state"
      class="ana__start"
      @click="guard(() => agent.analyze(projectId, path))"
    >
      Analyser avec l'agent
    </BaseButton>
    <p v-else-if="state.pending" class="ana__muted" role="status">L'agent analyse l'échec…</p>
    <section v-else class="ana__card" aria-labelledby="ana-title">
      <header class="ana__head">
        <span id="ana-title" class="ana__label">Analyse de l'agent</span>
        <span class="ana__spacer" />
        <BaseButton variant="link" @click="agent.dismiss(projectId, path)">Masquer</BaseButton>
      </header>
      <div class="ana__body">
        <p v-if="state.error" class="ana__error" role="alert">{{ state.error }}</p>
        <template v-else-if="analysis">
          <p class="ana__title">
            <b>{{ CATEGORY_LABELS[analysis.category] }}</b>
            <span class="ana__chip">{{ CONFIDENCE_LABELS[analysis.confidence] }}</span>
          </p>
          <p v-if="analysis.title" class="ana__subtitle">{{ analysis.title }}</p>
          <p class="ana__text">{{ analysis.explanation }}</p>
          <dl class="ana__facts">
            <dt>Attendu</dt>
            <dd class="ana__mono">{{ analysis.expected || "—" }}</dd>
            <dt>Obtenu</dt>
            <dd class="ana__mono">{{ analysis.obtained || "—" }}</dd>
            <dt>Historique</dt>
            <dd>{{ analysis.history }}</dd>
          </dl>
          <div v-if="analysis.suggestions.length > 0" class="ana__actions">
            <BaseButton v-for="(s, i) in analysis.suggestions" :key="i" @click="run(s)">
              {{ label(s) }}
            </BaseButton>
          </div>
          <p class="ana__muted">{{ analysis.sent }} · {{ analysis.model }}</p>
        </template>
        <BaseButton
          v-if="state.error"
          variant="link"
          @click="guard(() => agent.analyze(projectId, path))"
          >Réessayer</BaseButton
        >
      </div>
    </section>
  </div>
</template>

<style scoped>
.ana {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ana__start {
  align-self: flex-start;
}

.ana__card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.ana__head {
  display: flex;
  align-items: center;
  min-height: var(--control-md);
  padding: 0 0.875rem;
  border-bottom: 1px solid var(--color-border);
}

.ana__label {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.ana__spacer {
  flex: 1;
}

.ana__body {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding: 0.75rem 0.875rem;
  line-height: 1.5;
}

.ana__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.ana__title b {
  font-weight: 600;
}

.ana__chip {
  padding: 0 0.4rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-small);
  background-color: var(--color-chip);
}

.ana__subtitle,
.ana__text {
  margin: 0;
}

.ana__facts {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr);
  gap: 0.25rem 0.625rem;
  margin: 0;
  padding: 0.5rem 0.625rem;
  border-radius: var(--radius-md);
  background-color: var(--color-chip);
}

.ana__facts dt {
  color: var(--color-muted);
}

.ana__facts dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.ana__mono {
  font: var(--text-small) var(--font-mono);
}

.ana__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ana__muted {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.ana__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
