<script setup lang="ts">
/**
 * Fil d'une connexion WebSocket (docs/plan-v3.md, lot C, écran 4.5-c, WS3) : ↑ envoyés et ↓ reçus,
 * horodatés, le message attendu marqué, puis la fin : « ✓ order.paid reçu en 4,1 s · connexion
 * fermée », ou « ✕ order.paid non reçu », dont le bandeau de la réponse donne la raison. Le cœur
 * tient le fil (`WsTranscript`) ; ce composant ne fait qu'afficher.
 */
import { computed } from "vue";

import { countLabel, formatDuration } from "@/lib/format";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const transcript = computed(() => outcome.value?.response.websocket ?? null);

const clock = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Résultat de l'attente, rendu par le cœur (assertion « attente »). */
const wait = computed(() => outcome.value?.assertions.find((a) => a.id === "attente") ?? null);
const expected = computed(() => {
  const value = editor.value?.draft?.websocket.wait?.value;
  return value === null || value === undefined || value === "" ? "Message attendu" : String(value);
});

const ending = computed(() => {
  const t = transcript.value;
  if (!t) return "";
  if (t.closedByServer !== null) return `fermée par le serveur (code ${t.closedByServer})`;
  return t.closed ? "connexion fermée" : "connexion laissée ouverte";
});

const received = computed(
  () => transcript.value?.messages.filter((message) => !message.outgoing).length ?? 0,
);

const matchedAfter = computed(() => {
  const t = transcript.value;
  if (t?.matched === null || t?.matched === undefined) return null;
  return t.messages[t.matched]?.afterMs ?? null;
});
</script>

<template>
  <div v-if="transcript" class="wsm">
    <p v-if="transcript.messages.length === 0" class="wsm__empty">Aucun message échangé.</p>
    <ol v-else class="wsm__list" aria-label="Messages de la connexion">
      <li
        v-for="(message, index) in transcript.messages"
        :key="index"
        class="wsm__row"
        :class="{ 'wsm__row--matched': index === transcript.matched }"
      >
        <span
          class="wsm__way"
          :class="message.outgoing ? 'wsm__way--out' : 'wsm__way--in'"
          :title="message.outgoing ? 'Envoyé' : 'Reçu'"
          >{{ message.outgoing ? "↑" : "↓" }}</span
        >
        <span class="visually-hidden">{{ message.outgoing ? "Envoyé" : "Reçu" }}</span>
        <time class="wsm__time" :datetime="new Date(message.at).toISOString()">{{
          clock.format(new Date(message.at))
        }}</time>
        <code class="wsm__data">{{ message.data }}</code>
      </li>
    </ol>
    <p class="wsm__end" :class="wait && !wait.passed ? 'wsm__end--ko' : 'wsm__end--ok'">
      <template v-if="wait && wait.passed && matchedAfter !== null">
        <span aria-hidden="true">✓</span> {{ expected }} reçu en
        {{ formatDuration(matchedAfter) }}
      </template>
      <template v-else-if="wait"
        ><span aria-hidden="true">✕</span> {{ expected }} non reçu</template
      >
      <template v-else>{{ countLabel(received, "reçu", "reçus") }}</template>
      <span class="wsm__closed"> · {{ ending }}</span>
    </p>
  </div>
</template>

<style scoped>
.wsm {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.wsm__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* La ligne déborde de 8 px, pour que le fond du message attendu ne décale pas ses colonnes. */
.wsm__row {
  display: grid;
  grid-template-columns: 1rem auto minmax(0, 1fr);
  align-items: baseline;
  gap: 0.625rem;
  margin-inline: -0.5rem;
  padding: 0.375rem 0.5rem;
  border-radius: var(--radius-md);
}

.wsm__row--matched {
  background-color: var(--color-accent-soft);
}

.wsm__way {
  font-weight: 600;
  text-align: center;
}

.wsm__way--out {
  color: var(--color-text);
}

.wsm__way--in {
  color: var(--color-success);
}

.wsm__time {
  font: var(--text-small) / 1.4 var(--font-mono);
  color: var(--color-muted);
}

.wsm__data {
  overflow-wrap: anywhere;
  font: var(--editor-font-size) / 1.5 var(--editor-font);
  color: var(--color-text);
  white-space: pre-wrap;
}

.wsm__empty,
.wsm__end {
  margin: 0;
  font-size: var(--text-body);
}

.wsm__end--ok {
  color: var(--color-success);
}

.wsm__end--ko {
  color: var(--color-danger);
}

.wsm__closed {
  color: var(--color-muted);
}
</style>
