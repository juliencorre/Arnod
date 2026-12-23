<script setup lang="ts">
/**
 * « Envoyé », dans le « ⋯ » de la réponse (écran 5.1-h, docs/plan-mvp-e-tests-etapes.md, VD2, VD3) :
 * la requête telle qu'elle est partie (secrets masqués par le cœur), les valeurs dynamiques tirées
 * à cet envoi, les variables lues et les valeurs extraites. « Garder » range une valeur tirée dans
 * une variable du test : une extraction de la valeur envoyée, ajoutée à la requête.
 *
 * AM29 : « URL résolue », « En-têtes », le corps envoyé avec ses valeurs tirées surlignées, puis
 * les variables utilisées et leur source (nom de l'environnement, « locale », « extraite »).
 */
import { computed } from "vue";

import FactsList from "@/components/ui/FactsList.vue";
import { tokenLine } from "@/lib/auth";
import { drawnParts, sourceLabel } from "@/lib/sent";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DrawnValue } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
/** Ce qui est parti ; sur un échec réseau, ce qui était prêt à partir (5.1-i, E7). */
const sent = computed(() => editor.value?.outcome?.sent ?? editor.value?.sendFailure?.sent ?? null);

/** Corps envoyé, réindenté s'il est en JSON. */
const body = computed(() => {
  const text = sent.value?.body ?? null;
  if (text === null) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
});

/** Corps découpé autour des valeurs tirées, pour les surligner. */
const bodyParts = computed(() =>
  body.value === null ? [] : drawnParts(body.value, sent.value?.drawn ?? []),
);

/** Variable où la valeur tirée est déjà gardée, d'après les extractions de la requête. */
function keptAs(drawn: DrawnValue): string | null {
  if (drawn.source === null) return null;
  return editor.value?.draft?.extractions.find((e) => e.source === drawn.source)?.name ?? null;
}

function keep(drawn: DrawnValue): void {
  workbench.keepDrawn(props.editorKey, drawn);
}
</script>

<template>
  <div v-if="sent" class="sent" role="region" aria-label="Requête envoyée" tabindex="0">
    <h3 class="sent__title">URL résolue</h3>
    <p class="sent__line">
      <span class="sent__method">{{ sent.method }}</span>{{ " "
      }}<code class="sent__url">{{ sent.url }}</code>
    </p>

    <h3 class="sent__title">En-têtes</h3>
    <FactsList class="sent__headers" :facts="sent.headers" />

    <!-- AM35 (3.4-b) : le jeton OAuth 2 ajouté à l'envoi, jamais sa valeur. -->
    <template v-if="sent.oauth2">
      <h3 class="sent__title">Jeton OAuth 2</h3>
      <p class="sent__token">
        {{ tokenLine(sent.oauth2.status) }} · de <code>{{ sent.oauth2.tokenUrl }}</code>
      </p>
    </template>

    <template v-if="body !== null">
      <h3 class="sent__title">Corps envoyé</h3>
      <pre class="sent__body"><template v-for="(part, index) in bodyParts" :key="index"><mark
            v-if="part.drawn"
            class="sent__drawn"
            :title="`Tirée à cet envoi : {{${part.drawn}}}`"
          >{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></pre>
    </template>

    <template v-if="sent.drawn.length > 0">
      <h3 class="sent__title">Valeurs tirées à cet envoi</h3>
      <ul class="sent__table" aria-label="Valeurs tirées">
        <li v-for="(drawn, index) in sent.drawn" :key="index" class="sent__row">
          <code class="sent__name">{{ drawn.name }}</code>
          <code class="sent__value" :title="drawn.value">{{ drawn.value }}</code>
          <span v-if="keptAs(drawn)" class="sent__kept">gardée : {{ keptAs(drawn) }}</span>
          <button
            v-else-if="drawn.source !== null"
            type="button"
            class="sent__keep"
            :aria-label="`Garder ${drawn.name} dans une variable`"
            :title="`Ranger la valeur dans une variable du test, que les étapes suivantes réutilisent (${drawn.source})`"
            @click="keep(drawn)"
          >
            Garder
          </button>
        </li>
      </ul>
    </template>

    <template v-if="sent.used.length > 0">
      <h3 class="sent__title">Variables utilisées</h3>
      <ul class="sent__table" aria-label="Variables utilisées">
        <li v-for="used in sent.used" :key="used.name" class="sent__row">
          <code class="sent__name">{{ used.name }}</code>
          <code class="sent__value" :title="used.value">{{ used.value }}</code>
          <span class="sent__origin" :class="`sent__origin--${used.source}`">{{
            sourceLabel(used.source, sent.environment)
          }}</span>
        </li>
      </ul>
    </template>

    <template v-if="sent.extracted.length > 0">
      <h3 class="sent__title">Valeurs extraites</h3>
      <ul class="sent__table" aria-label="Valeurs extraites">
        <li v-for="value in sent.extracted" :key="value.name" class="sent__row">
          <code class="sent__name">{{ value.name }}</code>
          <code
            class="sent__value"
            :class="{ 'sent__value--missing': value.value === null }"
            :title="value.message ?? value.value ?? ''"
            >{{ value.value ?? "absente" }}</code
          >
          <span class="sent__origin">{{ value.source }}</span>
        </li>
      </ul>
    </template>
  </div>
  <p v-else class="sent__empty">Envoyez la requête pour voir ce qui part.</p>
</template>

<style scoped>
.sent {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.sent__title {
  margin: 0.5rem 0 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.sent__title:first-child {
  margin-top: 0;
}

.sent__line,
.sent__body {
  margin: 0;
  font: var(--text-small) / 1.6 var(--font-mono);
}

.sent__line {
  overflow-wrap: anywhere;
}

.sent__method {
  font-weight: 700;
}

.sent__url {
  font: inherit;
}

/* Le corps se lit en entier, sans cadre ni défilement propre : le panneau défile. */
.sent__body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* Valeur tirée à cet envoi, dans le corps envoyé (AM29). */
.sent__drawn {
  padding: 0 0.125rem;
  border-radius: var(--radius-sm);
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.sent__table {
  margin: 0;
  padding: 0;
  font-size: var(--text-small);
  list-style: none;
}

.sent__row {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr) auto;
  gap: 0.625rem;
  align-items: center;
  min-height: var(--control-sm);
  border-bottom: 1px solid var(--color-border);
}

.sent__name,
.sent__value {
  overflow: hidden;
  font-family: var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sent__name {
  color: var(--color-muted);
}

.sent__value--missing {
  color: var(--color-danger);
}

.sent__origin,
.sent__kept {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  color: var(--color-muted);
  background: var(--color-chip);
}

/* Variable locale : sa valeur reste sur le poste (5.1-h). */
.sent__origin--local,
.sent__kept {
  color: var(--color-link);
  background: var(--color-accent-soft);
}

.sent__keep {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  cursor: pointer;
}

.sent__keep:hover {
  text-decoration: underline;
}

.sent__keep:focus-visible,
.sent:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.sent__token,
.sent__empty {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
