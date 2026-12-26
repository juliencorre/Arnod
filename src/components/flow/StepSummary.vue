<script setup lang="ts">
/**
 * Ce que porte une étape, en une ligne (docs/plan-test-une-page.md, PT2) : « POST /orders » pour une
 * requête, « status = 201 » pour une condition. Sur sa ligne de la liste (4.2-a, 4.3-a), la nature
 * des autres étapes est écrite devant ; un nœud du schéma (4.3-b) la dit déjà en tête.
 */
import { computed } from "vue";

import {
  familyColor,
  isWordedDetail,
  KIND_FAMILY,
  requestMark,
  soapNature,
  stepDetail,
  stepNature,
  stepRequest,
} from "@/lib/flow";
import { vTitleIfCut } from "@/lib/truncate";
import { variableSegments } from "@/lib/variables";
import type { FlowStep, StepView } from "@/types/ipc";

const props = defineProps<{
  step: FlowStep;
  requests: StepView[];
  /** Nom de chaque contrat d'après son chemin (service d'une étape SOAP). */
  services: Record<string, string>;
  /** Écrit la nature devant ; la méthode d'une requête l'est toujours. */
  nature?: boolean;
}>();

const soap = computed(() => soapNature(props.step, props.requests) !== null);
/** Méthode d'une requête (« POST ») et sa classe de couleur. */
const method = computed(() => {
  if (props.step.kind !== "request" || soap.value) return null;
  const request = stepRequest(props.step, props.requests);
  return { text: requestMark(request), tone: (request?.method ?? "get").toLowerCase() };
});
const detail = computed(() => stepDetail(props.step, props.requests, props.services));
const parts = computed(() =>
  variableSegments(detail.value, new Set()).map(({ text }) => ({
    text,
    variable: text.startsWith("{{") && text.endsWith("}}"),
  })),
);
</script>

<template>
  <span class="summary">
    <span v-if="method" class="summary__method" :class="`summary__method--${method.tone}`">{{
      method.text
    }}</span>
    <span
      v-else-if="nature"
      class="summary__nature"
      :style="{ color: familyColor(KIND_FAMILY[step.kind]) }"
      >{{ soap ? "SOAP" : stepNature(step, requests) }}</span
    >
    <!-- Lue d'un trait par un lecteur d'écran : l'espace sépare la nature de ce qu'elle fait. -->
    {{ " " }}
    <span
      v-title-if-cut
      class="summary__detail"
      :class="{ 'summary__detail--words': isWordedDetail(step, detail) }"
      ><span v-for="(part, at) in parts" :key="at" :class="{ summary__variable: part.variable }">{{
        part.text
      }}</span></span
    >
  </span>
</template>

<style scoped>
.summary {
  display: flex;
  gap: 0.375rem;
  align-items: baseline;
  min-width: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.summary__nature,
.summary__method {
  flex: none;
  font-weight: 600;
}

.summary__method {
  font: 600 var(--text-caption) var(--font-mono);
}

.summary__method--get {
  color: var(--color-success);
}

.summary__method--post,
.summary__method--put,
.summary__method--patch {
  color: var(--color-link);
}

.summary__method--delete {
  color: var(--color-danger);
}

.summary__detail {
  min-width: 0;
  overflow: hidden;
  font: var(--text-small) var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary__detail--words {
  font-family: inherit;
}

.summary__variable {
  color: var(--color-link);
}
</style>
