<script setup lang="ts">
/**
 * Suivi d'une anomalie (6.4-b, 6.4-c ; docs/plan-recette-courte.md, RE11) : le commentaire, puis ce qui
 * s'est passé, le plus récent d'abord. Le commentaire en cours survit au choix d'une autre anomalie
 * (R7), et accompagne le statut que l'on change.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { shortDate, STATUS_LABELS } from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { Anomaly, AnomalyEvent } from "@/types/ipc";

const props = defineProps<{ projectId: string; anomaly: Anomaly; level: "h3" | "h4" }>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const ids = { title: useId(), comment: useId() };

const events = computed(() => [...props.anomaly.history].reverse());

function title(e: AnomalyEvent): string {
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

function quote(e: AnomalyEvent): string | null {
  if (e.text === "" || e.kind === "created" || e.kind === "replay") return null;
  if (e.kind === "status" && e.status === "closed") return null;
  return `« ${e.text} »`;
}

const text = computed({
  get: () => anomalies.commentOf(props.projectId, props.anomaly.id),
  set: (value) => {
    anomalies.setComment(props.projectId, props.anomaly.id, value);
  },
});

function send(): void {
  guard(() => anomalies.comment(props.projectId, props.anomaly.id));
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    send();
  }
}
</script>

<template>
  <section class="follow" :aria-labelledby="ids.title">
    <component :is="level" :id="ids.title" class="page__part">Suivi</component>
    <label :for="ids.comment" class="visually-hidden">Ajouter un commentaire</label>
    <textarea
      :id="ids.comment"
      v-model="text"
      class="follow__comment"
      rows="2"
      placeholder="Ajouter un commentaire…"
      @keydown="onKeydown"
    />
    <BaseButton v-if="text.trim() !== ''" class="follow__send" @click="send">Commenter</BaseButton>
    <ol class="follow__history">
      <li v-for="(e, at) in events" :key="events.length - at" class="follow__event">
        <strong
          :class="{
            'follow__event--ok': e.kind === 'replay' && e.passed === true,
            'follow__event--ko': e.kind === 'replay' && e.passed === false,
          }"
          >{{ title(e) }}</strong
        >
        <span class="follow__by">{{ e.by }} · {{ shortDate(e.at) }}</span>
        <span v-if="quote(e)">{{ quote(e) }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.follow {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.follow__comment {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

.follow__send {
  align-self: flex-end;
}

.follow__history {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0 0 0 0.75rem;
  border-left: 1px solid var(--color-border);
  list-style: none;
}

.follow__event {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.follow__event strong {
  font-weight: 600;
}

.follow__event--ok {
  color: var(--color-success);
}

.follow__event--ko {
  color: var(--color-danger);
}

.follow__by {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
