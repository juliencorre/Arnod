<script setup lang="ts">
/**
 * Chronologie d'un envoi (lot K, écran 5.1-c) : où le temps est passé, mesuré par le cœur
 * (`http::Timeline`). Chaque phase est une barre placée à la suite de la précédente ; une
 * connexion reprise du pool n'a ni DNS ni connexion, ce qui est dit plutôt que montré à zéro.
 *
 * Échec réseau (5.1-i, étude des parcours E7) : les phases mesurées jusqu'à l'échec, la phase
 * qui a échoué marquée « échec » (jamais la couleur seule).
 *
 * Envoi en cours (5.1-a, E1) : les phases déjà franchies, diffusées par le cœur, puis la phase en
 * cours, marquée « en cours », qui s'allonge avec le temps écoulé.
 */
import { computed } from "vue";

import { formatDuration, formatElapsed } from "@/lib/format";
import type { NetworkFailure, SendPhases, Timeline } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    timeline: Timeline | null;
    /** Échec réseau : la chronologie jusqu'à l'échec, à la place de `timeline`. */
    failure?: NetworkFailure | null;
    /** Envoi en cours : phases franchies (ou `null` avant la première) et temps écoulé. */
    live?: { phases: SendPhases | null; elapsedMs: number } | null;
    /** Assertion de durée évaluée (« responseTime inférieur à 500 ms ») : elle porte sur le total. */
    durationCheck?: string | null;
  }>(),
  { failure: null, live: null, durationCheck: null },
);

interface Row {
  label: string;
  ms: number;
  kind: "network" | "server" | "receive" | "failed" | "current";
}

/** Phases d'un envoi en cours : celles franchies, puis celle en cours (5.1-a). */
function liveRows(phases: SendPhases | null, elapsed: number): Row[] {
  const list: Row[] = [];
  const dns = phases?.dnsMs ?? 0;
  const connect = phases?.connectMs ?? 0;
  const connection = phases?.secure ? "Connexion et TLS" : "Connexion";
  if (phases?.dnsMs != null) list.push({ label: "DNS", ms: phases.dnsMs, kind: "network" });
  if (phases?.connectMs != null) {
    list.push({ label: connection, ms: phases.connectMs, kind: "network" });
  } else if (phases?.connecting) {
    list.push({ label: connection, ms: Math.max(elapsed - dns, 0), kind: "current" });
    return list;
  }
  const firstByte = phases?.firstByteMs ?? null;
  if (firstByte === null) {
    list.push({
      label: "Attente du serveur",
      ms: Math.max(elapsed - dns - connect, 0),
      kind: "current",
    });
    return list;
  }
  list.push({
    label: "Attente du serveur",
    ms: Math.max(firstByte - dns - connect, 0),
    kind: "server",
  });
  list.push({ label: "Réception", ms: Math.max(elapsed - firstByte, 0), kind: "current" });
  return list;
}

const rows = computed<Row[]>(() => {
  const list: Row[] = [];
  if (props.live) return liveRows(props.live.phases, props.live.elapsedMs);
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

const total = computed(
  () => props.live?.elapsedMs ?? props.failure?.elapsedMs ?? props.timeline?.totalMs ?? 0,
);
const reused = computed(() => !props.failure && !props.live && props.timeline?.connectMs === null);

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
          <template v-if="row.kind === 'current'">en cours…</template>
          <template v-else>
            <span v-if="row.kind === 'failed'" class="timeline__failed">échec · </span
            >{{ formatDuration(row.ms) }}
          </template>
        </dd>
      </div>
    </dl>
    <p class="timeline__total">
      <span>{{ live ? "Écoulé" : failure ? "Échec après" : "Total" }}</span>
      <strong>{{ live ? formatElapsed(total) : formatDuration(total) }}</strong>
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

.timeline__label {
  color: var(--color-muted);
}

.timeline__ms {
  text-align: right;
  font: var(--text-small) / 1.4 var(--font-mono);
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

/* L'attente du serveur se voit d'abord : c'est la seule phase que l'API testée explique (5.1-c). */
.timeline__bar--network,
.timeline__bar--receive {
  background: var(--color-border-strong);
}

.timeline__bar--server {
  background: var(--color-accent);
}

.timeline__bar--failed {
  background: var(--color-danger);
}

/* Phase en cours (5.1-a) : rayée, elle s'allonge avec le temps écoulé. */
.timeline__bar--current {
  background: repeating-linear-gradient(
    -45deg,
    var(--color-accent),
    var(--color-accent) 0.25rem,
    var(--color-accent-soft) 0.25rem,
    var(--color-accent-soft) 0.5rem
  );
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
