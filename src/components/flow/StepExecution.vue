<script setup lang="ts">
/**
 * Exécution d'une étape choisie (4.3-d, panneau de l'étape après un run ; d'après l'étape IHM de
 * 4.3 : « ✓ Réussie », la durée, puis des onglets) : ce que la ligne du run donne (statut, erreur,
 * assertions avec la valeur reçue, valeurs extraites, détail d'une condition ou d'une boucle) et,
 * pour une étape qui joue une requête, l'échange gardé par le cœur (`ResultBook`, E9) : la
 * requête telle qu'elle est partie (URL résolue, en-têtes, corps, variables lues) et la réponse
 * (code, durée, taille, en-têtes, corps mis en forme par le cœur). Rien n'est calculé ici :
 * l'interface relit et affiche.
 */
import { computed, ref, watch } from "vue";

import { formatBytes, formatDuration, formatTime } from "@/lib/format";
import { bodyPathOf, sourceLabel } from "@/lib/sent";
import type { StepPanelTab } from "@/stores/flows";
import { type LineResult, useRunsStore } from "@/stores/runs";
import type { AssertionResult, BodyToken, RenderedBody, RunItem } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  item: RunItem;
  tab: Exclude<StepPanelTab, "definition">;
  /** Fin du run qui a joué l'étape : un envoi plus récent de la requête est signalé. */
  finishedAt: number | null;
  /** Révision du run, pour relire l'échange quand il avance. */
  revision: number;
}>();

const runs = useRunsStore();

/** Une ligne qui joue une requête du projet (pas une étape d'une autre nature : `#`). */
const playsRequest = computed(
  () =>
    !props.item.path.includes("#") && (props.item.kind === "request" || props.item.kind === "wait"),
);

const exchange = ref<LineResult | null>(null);
const loading = ref(false);
/** Lecture en cours : une réponse arrivée après une lecture plus récente est ignorée. */
let reading = 0;

watch(
  () => [props.item.path, props.item.status, props.revision, playsRequest.value] as const,
  async () => {
    const ticket = ++reading;
    const { item } = props;
    if (!playsRequest.value || ["skipped", "pending", "running"].includes(item.status)) {
      exchange.value = null;
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const found = await runs.lineResult(props.projectId, item.path);
      if (ticket === reading) exchange.value = found;
    } catch {
      if (ticket === reading) exchange.value = null;
    } finally {
      if (ticket === reading) loading.value = false;
    }
  },
  { immediate: true },
);

const result = computed(() => exchange.value?.result ?? null);
const response = computed(() => result.value?.outcome?.response ?? null);
/** Ce qui est parti ; sur un échec réseau, ce qui était prêt à partir (5.1-i). */
const sent = computed(() => result.value?.outcome?.sent ?? result.value?.failure?.sent ?? null);
const failure = computed(() => result.value?.failure ?? null);

/** L'échange gardé vient d'un envoi fait après le run (la requête renvoyée seule depuis). */
const newer = computed(() => {
  const at = result.value?.receivedAt ?? null;
  return at !== null && props.finishedAt !== null && at > props.finishedAt + 1000 ? at : null;
});

/** Corps envoyé, mis en forme par le cœur (JSON indenté, XML) ; `null` sans corps. */
const sentBody = ref<RenderedBody | null>(null);
watch(
  sent,
  async (current) => {
    const ticket = reading;
    const text = current?.body ?? null;
    if (current === null || text === null || text === "") {
      sentBody.value = null;
      return;
    }
    try {
      const rendered = await runs.renderSent(text, current.headers);
      if (ticket === reading) sentBody.value = rendered;
    } catch {
      if (ticket === reading)
        sentBody.value = {
          format: "text",
          detected: "text",
          lines: text.split("\n").map((line) => [{ kind: "text", text: line }]),
          notice: null,
        };
    }
  },
  { immediate: true },
);

/**
 * Valeur reçue, extraite ou utilisée : un objet ou un tableau JSON est montré indenté, sur
 * plusieurs lignes ; `null` pour une valeur simple, écrite sur sa ligne.
 */
function pretty(value: string | null): string | null {
  if (value === null) return null;
  const text = value.trim();
  if (!(text.startsWith("{") || text.startsWith("["))) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? JSON.stringify(parsed, null, 2) : null;
  } catch {
    return null;
  }
}

const failed = computed(() =>
  props.item.assertions.filter((check) => !check.passed && !check.ignored),
);

/** Valeurs lues par les assertions en échec, surlignées dans le corps reçu. */
const readPaths = computed(
  () => new Set(failed.value.map((check) => bodyPathOf(check.target)).filter((p) => p !== null)),
);

function readByFailure(token: BodyToken): boolean {
  return token.path !== undefined && token.kind !== "key" && readPaths.value.has(token.path);
}

function checkLabel(check: AssertionResult): string {
  if (check.id === "contrat") return "Conformité au contrat";
  return check.target;
}

function checkState(check: AssertionResult): string {
  if (check.ignored) return "Ignorée";
  return check.passed ? "Réussie" : "En échec";
}

const passedCases = computed(() => props.item.cases.filter((c) => c.status === "passed").length);
</script>

<template>
  <div class="exec">
    <!-- Résultat : erreur, détail, assertions avec la valeur reçue, valeurs extraites. -->
    <template v-if="tab === 'result'">
      <p v-if="item.status === 'skipped'" class="exec__muted">
        Non jouée : le test s'est arrêté avant cette étape, ou elle n'est pas sur le chemin suivi.
      </p>
      <p v-else-if="item.status === 'pending' || item.status === 'running'" class="exec__muted">
        {{ item.status === "running" ? "Exécution en cours…" : "En attente d'exécution." }}
      </p>
      <div v-if="item.error" class="exec__error" role="note">
        <p class="exec__error-title">{{ failure?.title ?? "Erreur" }}</p>
        <p class="exec__error-text">{{ item.error }}</p>
        <p v-if="failure?.explanation" class="exec__error-text">{{ failure.explanation }}</p>
      </div>

      <dl
        v-if="item.detail !== null || item.branch !== null || item.passes > 1"
        class="exec__facts"
      >
        <template v-if="item.branch !== null">
          <dt>Branche prise</dt>
          <dd>{{ item.branch ? "oui" : "non" }}</dd>
        </template>
        <template v-if="item.detail !== null && item.branch === null">
          <dt>Détail</dt>
          <dd>{{ item.detail }}</dd>
        </template>
        <template v-if="item.passes > 1">
          <dt>Passages</dt>
          <dd>{{ item.passes }}</dd>
        </template>
      </dl>

      <div v-if="item.cases.length > 0" class="exec__block">
        <p class="exec__label">Cas · {{ passedCases }} / {{ item.cases.length }} réussis</p>
        <ul class="exec__list" aria-label="Cas du jeu de données">
          <li
            v-for="c in item.cases"
            :key="c.number"
            class="exec__check"
            :class="c.status === 'passed' ? 'exec__check--ok' : 'exec__check--ko'"
          >
            <span class="exec__mark" aria-hidden="true">{{
              c.status === "passed" ? "✓" : "✕"
            }}</span>
            <span>Cas {{ c.number }}</span>
            <span class="exec__muted">
              {{ c.httpStatus ?? "" }}
              {{ c.durationMs === null ? "" : formatDuration(c.durationMs) }}
            </span>
            <p v-if="c.error" class="exec__detail">{{ c.error }}</p>
          </li>
        </ul>
      </div>

      <div v-if="item.assertions.length > 0" class="exec__block">
        <p class="exec__label">
          Assertions · {{ item.assertions.length - failed.length }} / {{ item.assertions.length }}
        </p>
        <ul class="exec__list" aria-label="Résultat des assertions">
          <li
            v-for="check in item.assertions"
            :key="check.id"
            class="exec__check"
            :class="
              check.ignored
                ? 'exec__check--muted'
                : check.passed
                  ? 'exec__check--ok'
                  : 'exec__check--ko'
            "
          >
            <span class="exec__mark" aria-hidden="true">{{
              check.ignored ? "–" : check.passed ? "✓" : "✕"
            }}</span>
            <span class="visually-hidden">{{ checkState(check) }} :</span>
            <code class="exec__target">{{ checkLabel(check) }}</code>
            <span v-if="check.message && !check.passed" class="exec__muted">{{
              check.message
            }}</span>
            <template v-else-if="check.actual !== null">
              <span class="exec__muted">reçu</span>
              <pre v-if="pretty(check.actual)" class="exec__pretty">{{ pretty(check.actual) }}</pre>
              <code v-else class="exec__value">{{ check.actual }}</code>
            </template>
          </li>
        </ul>
      </div>
      <p
        v-else-if="
          item.kind === 'request' && !['skipped', 'pending', 'running'].includes(item.status)
        "
        class="exec__muted"
      >
        Aucune assertion : l'étape réussit si le statut est inférieur à 400.
      </p>

      <div v-if="item.extracted.length > 0" class="exec__block">
        <p class="exec__label">Extrait pour les étapes suivantes</p>
        <ul class="exec__list" aria-label="Valeurs extraites">
          <li v-for="value in item.extracted" :key="value.name" class="exec__pair">
            <code class="exec__target">{{ value.name }}</code>
            <span class="exec__muted">← {{ value.source }}</span>
            <pre v-if="pretty(value.value)" class="exec__pretty">{{ pretty(value.value) }}</pre>
            <code
              v-else
              class="exec__value"
              :class="{ 'exec__value--missing': value.value === null }"
              :title="value.message ?? value.value ?? ''"
              >{{ value.value ?? "absente" }}</code
            >
            <p v-if="value.value === null && value.message" class="exec__detail">
              {{ value.message }}
            </p>
          </li>
        </ul>
      </div>
    </template>

    <!-- Envoyé : la requête telle qu'elle est partie, variables remplacées, secrets masqués. -->
    <template v-else-if="tab === 'sent'">
      <p v-if="loading && !exchange" class="exec__muted">Lecture de l'échange…</p>
      <template v-else-if="sent">
        <p v-if="newer !== null" class="exec__note">
          Envoi seul de {{ formatTime(newer) }}, plus récent que le run.
        </p>
        <p v-if="failure?.notSent" class="exec__note">
          Préparée, mais pas partie : {{ failure.title }}.
        </p>
        <p class="exec__label">URL résolue</p>
        <p class="exec__url">
          <b class="exec__method">{{ sent.method }}</b> <code>{{ sent.url }}</code>
        </p>
        <p class="exec__muted">Environnement : {{ sent.environment }}</p>
        <details class="exec__fold" :open="sent.headers.length <= 6">
          <summary class="exec__label">En-têtes · {{ sent.headers.length }}</summary>
          <dl class="exec__headers">
            <template v-for="([name, value], index) in sent.headers" :key="index">
              <dt>{{ name }}</dt>
              <dd>{{ value }}</dd>
            </template>
          </dl>
        </details>
        <template v-if="sentBody !== null">
          <p class="exec__label">Corps envoyé</p>
          <div class="exec__code" role="region" tabindex="0" aria-label="Corps envoyé">
            <div v-for="(tokens, n) in sentBody.lines" :key="n" class="exec__code-line">
              <span v-for="(token, t) in tokens" :key="t" :class="'tok--' + token.kind">{{
                token.text
              }}</span>
            </div>
          </div>
        </template>
        <template v-if="sent.used.length > 0">
          <p class="exec__label">Variables utilisées · {{ sent.used.length }}</p>
          <ul class="exec__list" aria-label="Variables utilisées">
            <li v-for="used in sent.used" :key="used.name" class="exec__pair">
              <code class="exec__target">{{ used.name }}</code>
              <span class="exec__muted">{{ sourceLabel(used.source, sent.environment) }}</span>
              <pre v-if="pretty(used.value)" class="exec__pretty">{{ pretty(used.value) }}</pre>
              <code v-else class="exec__value" :title="used.value">{{ used.value }}</code>
            </li>
          </ul>
        </template>
        <template v-if="sent.drawn.length > 0">
          <p class="exec__label">Valeurs tirées · {{ sent.drawn.length }}</p>
          <ul class="exec__list" aria-label="Valeurs tirées">
            <li v-for="(drawn, index) in sent.drawn" :key="index" class="exec__pair">
              <code class="exec__target">{{ drawn.name }}</code>
              <code class="exec__value" :title="drawn.value">{{ drawn.value }}</code>
            </li>
          </ul>
        </template>
      </template>
      <p v-else-if="item.error" class="exec__muted">
        Rien n'est parti : l'étape s'est arrêtée avant l'envoi (voir Résultat).
      </p>
      <p v-else class="exec__muted">
        L'échange n'est plus en mémoire (Arnod relancé depuis le run) : exécutez le test pour le
        revoir.
      </p>
    </template>

    <!-- Réponse : code, durée, taille, en-têtes, corps mis en forme par le cœur. -->
    <template v-else>
      <p v-if="loading && !exchange" class="exec__muted">Lecture de l'échange…</p>
      <template v-else-if="response">
        <p v-if="newer !== null" class="exec__note">
          Envoi seul de {{ formatTime(newer) }}, plus récent que le run.
        </p>
        <p class="exec__status">
          <span
            class="exec__code-badge"
            :class="response.status < 400 ? 'exec__code-badge--ok' : 'exec__code-badge--ko'"
            >{{ response.status }} {{ response.statusText }}</span
          >
          <span>{{ formatDuration(response.totalMs) }}</span>
          <span>{{ formatBytes(response.sizeBytes) }}</span>
        </p>
        <details class="exec__fold">
          <summary class="exec__label">En-têtes · {{ response.headers.length }}</summary>
          <dl class="exec__headers">
            <template v-for="([name, value], index) in response.headers" :key="index">
              <dt>{{ name }}</dt>
              <dd>{{ value }}</dd>
            </template>
          </dl>
        </details>
        <p class="exec__label">Corps</p>
        <div
          v-if="exchange?.body && exchange.body.lines.length > 0 && response.body !== ''"
          class="exec__code"
          role="region"
          tabindex="0"
          aria-label="Corps de la réponse"
        >
          <div v-for="(tokens, n) in exchange.body.lines" :key="n" class="exec__code-line">
            <span
              v-for="(token, t) in tokens"
              :key="t"
              :class="['tok--' + token.kind, { 'tok--read': readByFailure(token) }]"
              :title="readByFailure(token) ? 'Valeur lue par l\'assertion en échec' : undefined"
              >{{ token.text }}</span
            >
          </div>
        </div>
        <p v-else class="exec__muted">Corps vide.</p>
        <p v-if="response.truncated" class="exec__muted">Corps coupé à 5 Mo.</p>
      </template>
      <p v-else-if="item.error" class="exec__muted">
        Aucune réponse reçue : l'étape s'est arrêtée en erreur (voir Résultat).
      </p>
      <p v-else class="exec__muted">
        L'échange n'est plus en mémoire (Arnod relancé depuis le run) : exécutez le test pour le
        revoir.
      </p>
    </template>
  </div>
</template>

<style scoped>
.exec {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  font-size: var(--text-small);
}

.exec__code:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.exec__label {
  margin: 0.25rem 0 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.exec__muted {
  margin: 0;
  color: var(--color-muted);
}

.exec__note {
  margin: 0;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-md);
  color: var(--color-text);
  background-color: var(--color-chip);
}

.exec__block {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.exec__error {
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  background-color: var(--color-danger-soft);
}

.exec__error-title {
  margin: 0;
  font-weight: 600;
  color: var(--color-danger);
}

.exec__error-text {
  margin: 0.25rem 0 0;
  overflow-wrap: anywhere;
  color: var(--color-text);
}

.exec__facts {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.125rem 0.75rem;
  margin: 0;
}

.exec__facts dt {
  color: var(--color-muted);
}

.exec__facts dd {
  margin: 0;
}

.exec__list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.exec__check,
.exec__pair {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.375rem;
  min-width: 0;
}

.exec__mark {
  width: 1ch;
  font-weight: 600;
}

.exec__check--ok .exec__mark {
  color: var(--color-success);
}

.exec__check--ko .exec__mark,
.exec__check--ko .exec__target {
  color: var(--color-danger);
}

.exec__check--muted {
  color: var(--color-muted);
}

.exec__detail {
  flex-basis: 100%;
  margin: 0 0 0 calc(1ch + 0.375rem);
  overflow-wrap: anywhere;
  color: var(--color-muted);
}

.exec__target,
.exec__value,
.exec__url code {
  font: var(--text-small) var(--font-mono);
  overflow-wrap: anywhere;
}

.exec__value {
  color: var(--color-text);
}

.exec__value--missing {
  color: var(--color-danger);
}

.exec__url {
  margin: 0;
  overflow-wrap: anywhere;
}

.exec__method {
  font: 600 var(--text-caption) var(--font-mono);
}

.exec__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.exec__code-badge {
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-small) var(--font-mono);
}

.exec__code-badge--ok {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.exec__code-badge--ko {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.exec__fold summary {
  cursor: pointer;
}

.exec__headers {
  display: grid;
  grid-template-columns: minmax(6rem, auto) minmax(0, 1fr);
  gap: 0.125rem 0.75rem;
  margin: 0.25rem 0 0;
  font: var(--text-small) var(--font-mono);
}

.exec__headers dt {
  color: var(--color-muted);
  overflow-wrap: anywhere;
}

.exec__headers dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.exec__code {
  max-height: 22rem;
  margin: 0;
  padding: 0.5rem 0.625rem;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-family: var(--editor-font);
  font-size: var(--editor-font-size);
  white-space: pre-wrap;
  word-break: break-word;
  background-color: var(--color-bg);
}

/* Valeur JSON (objet, tableau) reçue ou extraite : indentée, sous son nom. */
.exec__pretty {
  flex-basis: 100%;
  max-height: 12rem;
  margin: 0 0 0 calc(1ch + 0.375rem);
  padding: 0.25rem 0.5rem;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-family: var(--editor-font);
  font-size: var(--editor-font-size);
  white-space: pre;
  background-color: var(--color-bg);
}

.exec__code-line {
  min-height: 1lh;
  white-space: pre-wrap;
  word-break: break-word;
}

.tok--string,
.tok--attrValue {
  color: var(--color-code-string);
}

.tok--number {
  color: var(--color-code-number);
}

.tok--literal {
  color: var(--color-code-keyword);
}

.tok--tag {
  color: var(--color-code-tag);
}

.tok--attr {
  color: var(--color-code-attr);
}

.tok--punct,
.tok--comment {
  color: var(--color-muted);
}

/* Valeur lue par l'assertion en échec (comme dans le run, 5.2-f). */
.tok--read {
  border-radius: var(--radius-sm);
  background-color: var(--color-match);
}
</style>
