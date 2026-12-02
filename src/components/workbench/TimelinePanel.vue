<script setup lang="ts">
/**
 * Chronologie d'un envoi (lot K, écran 5.1-c) : où le temps est passé, mesuré par le cœur
 * (`http::Timeline`). Chaque phase est une barre placée à la suite de la précédente ; une
 * connexion reprise du pool n'a ni DNS ni connexion, ce qui est dit plutôt que montré à zéro.
 *
 * Échec réseau (5.1-i, étude des parcours E7) : les phases mesurées jusqu'à l'échec, la phase
 * qui a échoué marquée « échec » (jamais la couleur seule).
 */
import { computed } from "vue";

import { formatDuration } from "@/lib/format";
import type { NetworkFailure, Timeline } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    timeline: Timeline | null;
    /** Échec réseau : la chronologie jusqu'à l'échec, à la place de `timeline`. */
    failure?: NetworkFailure | null;
    /** Assertion de durée évaluée (« responseTime inférieur à 500 ms ») : elle porte sur le total. */
    durationCheck?: string | null;
  }>(),
  { failure: null, durationCheck: null },
);

interface Row {
  label: string;
  ms: number;
  kind: "network" | "server" | "receive" | "failed";
}

const rows = computed<Row[]>(() => {
  const list: Row[] = [];
  const failure = props.failure;
  if (failure) {
    const dns = failure.dnsMs ?? 0;
    const connection = failure.secure ? "Connexion et TLS" : "Connexion";
    if (failure.dnsMs !== null) list.push({ label: "DNS", ms: failure.dnsMs, kind: "network" });
    if (failure.connectMs === null) {
      list.push({ label: connection, ms: Math.max(failure.elapsedMs - dns, 0), kind: "failed" });
    } else {
      list.push({ label: connection, ms: failure.connectMs, kind: "network" });
      list.push({
        label: "Attente du serveur",
        ms: Math.max(failure.elapsedMs - dns - failure.connectMs, 0),
        kind: "failed",
      });
    }
    return list;
  }
  const t = props.timeline;
  if (!t) return list;
  if (t.dnsMs !== null) list.push({ label: "DNS", ms: t.dnsMs, kind: "network" });
  if (t.connectMs !== null) {
    list.push({
      label: t.secure ? "Connexion et TLS" : "Connexion",
      ms: t.connectMs,
      kind: "network",
    });
  }
  list.push({ label: "Attente du serveur", ms: t.serverMs, kind: "server" });
  list.push({ label: "Réception", ms: t.receiveMs, kind: "receive" });
  return list;
});

const total = computed(() => props.failure?.elapsedMs ?? props.timeline?.totalMs ?? 0);
const reused = computed(() => !props.failure && props.timeline?.connectMs === null);

/** Position et largeur de chaque barre, en pourcentage du total. */
function bar(index: number): Record<string, string> {
  const all = Math.max(total.value, 1);
  const before = rows.value.slice(0, index).reduce((sum, r) => sum + r.ms, 0);
  const row = rows.value[index];
  const width = row ? Math.max((row.ms / all) * 100, 0.8) : 0;
  return {
    marginLeft: `${String(Math.min((before / all) * 100, 99))}%`,
    width: `${String(Math.min(width, 100))}%`,
  };
}
</script>

<template>
  <div class="timeline">
    <dl class="timeline__rows">
      <div v-for="(row, index) in rows" :key="row.label" class="timeline__row">
        <dt class="timeline__label">{{ row.label }}</dt>
        <dd class="timeline__track" aria-hidden="true">
          <span class="timeline__bar" :class="`timeline__bar--${row.kind}`" :style="bar(index)" />
        </dd>
        <dd class="timeline__ms">
          <span v-if="row.kind === 'failed'" class="timeline__failed">échec · </span
          >{{ formatDuration(row.ms) }}
        </dd>
      </div>
    </dl>
    <p class="timeline__total">
      <span>{{ failure ? "Échec après" : "Total" }}</span>
      <strong>{{ formatDuration(total) }}</strong>
    </p>
    <p v-if="reused" class="timeline__note">
      Connexion réutilisée : ni DNS ni connexion pour cet envoi.
    </p>
    <p v-if="durationCheck" class="timeline__note">
      L'assertion « {{ durationCheck }} » porte sur ce total.
    </p>
  </div>
</template>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0;
}

.timeline__rows {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
}

.timeline__row {
  display: grid;
  grid-template-columns: 9rem minmax(0, 1fr) minmax(4.5rem, max-content);
  align-items: center;
  gap: 0.75rem;
}

.timeline__label,
.timeline__ms,
.timeline__track {
  margin: 0;
}

.timeline__ms {
  text-align: right;
  font: var(--text-small) / 1.4 var(--font-mono);
  color: var(--color-muted);
}

.timeline__track {
  display: flex;
  height: 0.625rem;
}

.timeline__bar {
  display: block;
  height: 100%;
  border-radius: var(--radius-sm);
}

.timeline__bar--network {
  background: var(--color-muted);
}

.timeline__bar--server {
  background: var(--color-accent);
}

.timeline__bar--receive {
  background: var(--color-success);
}

.timeline__bar--failed {
  background: var(--color-danger);
}

.timeline__failed {
  color: var(--color-danger);
}

.timeline__total {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding-top: 0.5rem;
  border-top: 1px solid var(--color-border);
}

.timeline__total strong {
  font: 600 var(--text-body) / 1.4 var(--font-mono);
}

.timeline__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
