<script setup lang="ts">
/**
 * Contenu d'un onglet du résultat (V1 à V6 ; étude des parcours, X2, E6, E7) : corps, en-têtes,
 * assertions, envoyé, historique, chronologie, ou l'erreur d'envoi. La rangée d'onglets et la
 * ligne d'état sont dans `ResultSide` ; le corps (format, aperçu, filtre JSONPath) est dans
 * `ResponseBody` (`docs/plan-mvp-a-reponse.md`), les assertions dans `ResultAssertions`.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import HistoryPanel from "@/components/workbench/HistoryPanel.vue";
import NetworkFailurePanel from "@/components/workbench/NetworkFailurePanel.vue";
import ResponseBody from "@/components/workbench/ResponseBody.vue";
import ResultAssertions from "@/components/workbench/ResultAssertions.vue";
import SentPanel from "@/components/workbench/SentPanel.vue";
import TimelinePanel from "@/components/workbench/TimelinePanel.vue";
import WebsocketMessages from "@/components/workbench/WebsocketMessages.vue";
import { useGuard } from "@/composables/useGuard";
import { durationLabel } from "@/lib/assertions";
import type { ResultTab } from "@/lib/resultTabs";
import { useInputStore } from "@/stores/input";
import { useResponseStore } from "@/stores/response";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";

const props = withDefaults(
  defineProps<{
    editorKey: string;
    tab: ResultTab;
    /** Temps écoulé de l'envoi en cours, compté par la ligne d'état (5.1-a). */
    elapsedMs?: number;
  }>(),
  { elapsedMs: 0 },
);

const workbench = useWorkbenchStore();
const inputs = useInputStore();
const response = useResponseStore();
const toasts = useToastStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const failure = computed(() => editor.value?.sendFailure ?? null);

/** Assertion de durée évaluée, telle qu'écrite, citée sous le total de la chronologie (5.1-c). */
const durationCheck = computed(() => {
  const evaluated = outcome.value?.assertions.find((a) => a.target === "responseTime");
  if (!evaluated) return null;
  const written = editor.value?.draft?.assertions.find((a) => a.id === evaluated.id);
  return written ? durationLabel(written) : evaluated.target;
});

/** Lot H (3.4-g) : la réponse pose un cookie, gardé pour l'environnement. */
const setsCookie = computed(
  () => outcome.value?.response.headers.some(([n]) => n.toLowerCase() === "set-cookie") ?? false,
);

// --- Erreur d'envoi et son action (ER6) -------------------------------------------

/** Variables inconnues de la requête, d'après la dernière analyse de la saisie. */
const unknown = computed(() => inputs.inputs.get(props.editorKey)?.unknown ?? []);
const unknownNames = computed(() => unknown.value.map((v) => v.name).join(", "));
const environment = computed(() =>
  editor.value ? workbench.activeEnvironment(editor.value.projectId) : null,
);
/** « Environnements… » : la page des environnements du projet (3.3-a, AM43). */
function manageEnvironments(): void {
  if (editor.value) void workbench.openEnvironments(editor.value.projectId).catch(toasts.showError);
}

async function declareUnknown(): Promise<void> {
  if (!editor.value || unknown.value.length === 0) return;
  const names = unknownNames.value;
  const env = await inputs.declare(editor.value.projectId, unknown.value);
  toasts.show(`✓ ${names} ajoutée${unknown.value.length > 1 ? "s" : ""} à ${env}.`);
}
</script>

<template>
  <section class="response" aria-label="Réponse">
    <!-- 5.1-c bis : les envois gardés sur le poste restent consultables, même sans réponse. -->
    <HistoryPanel
      v-if="tab === 'history' && editor"
      :project-id="editor.projectId"
      :path="editor.path"
    />
    <!-- Lot H (5.1-i) : échec réseau expliqué, avec ce qu'on peut faire. -->
    <NetworkFailurePanel
      v-else-if="tab === 'error' && failure"
      :failure="failure"
      :editor-key="editorKey"
    />
    <!-- ER6 : l'erreur d'envoi propose son action (5.1-b). -->
    <div v-else-if="tab === 'error' && editor?.sendError" class="response__error" role="alert">
      <p class="response__error-title"><span aria-hidden="true">✕</span> Requête non envoyée</p>
      <p class="response__error-message">{{ editor.sendError }}</p>
      <p class="response__error-actions">
        <template v-if="unknown.length > 0">
          <BaseButton @click="guard(declareUnknown)">
            Ajouter<span class="visually-hidden"> {{ unknownNames }} à {{ environment }}</span>
          </BaseButton>
          <BaseButton @click="manageEnvironments">Environnements…</BaseButton>
        </template>
        <BaseButton v-else @click="guard(() => workbench.send(editorKey))">Réessayer</BaseButton>
      </p>
      <p v-if="unknown.length > 0" class="response__error-hint">
        « Ajouter » déclare {{ unknownNames }} dans {{ environment }} ; la requête n'est pas
        modifiée.
      </p>
    </div>
    <!-- E7 : un échec réseau garde « Envoyé » (la requête préparée, masquée) et
         « Chronologie », jusqu'à l'échec. -->
    <template v-else-if="failure">
      <TimelinePanel v-if="tab === 'timeline'" :timeline="null" :failure="failure" />
      <template v-else>
        <p class="response__info">
          {{
            failure.notSent
              ? `Rien n'est parti : la connexion à ${failure.host} a échoué avant l'envoi de la requête.`
              : `La requête est partie vers ${failure.host}, la réponse n'est pas arrivée.`
          }}
        </p>
        <SentPanel v-if="failure.sent" :editor-key="editorKey" />
      </template>
    </template>
    <!-- 5.1-a (E1) : pendant l'envoi, la chronologie se remplit en direct, phase par phase. -->
    <TimelinePanel
      v-else-if="editor?.sending && tab === 'timeline'"
      :timeline="null"
      :live="{ phases: response.phases[editorKey] ?? null, elapsedMs }"
    />
    <p v-else-if="editor?.sending" class="response__info">Envoi en cours…</p>
    <div v-else-if="!outcome" class="response__empty">
      <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M5 8a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM5 11h22M10 16l3 3-3 3m6 0h5"
        />
      </svg>
      <p class="response__info">Envoyez la requête pour voir la réponse.</p>
    </div>
    <!-- Corps : format, aperçu, actions et filtre JSONPath (docs/plan-mvp-a-reponse.md). -->
    <ResponseBody v-else-if="tab === 'body'" :editor-key="editorKey" />
    <!-- V3 lot C (4.5-c, WS3) : le fil d'une connexion WebSocket. -->
    <WebsocketMessages v-else-if="tab === 'messages'" :editor-key="editorKey" />
    <template v-else-if="tab === 'headers'">
      <dl class="response__headers">
        <template v-for="[name, value] in outcome.response.headers" :key="name + value">
          <dt>{{ name }}</dt>
          <dd>
            {{ value }}
            <!-- Lot H (3.4-g) : le cookie reçu est gardé pour l'environnement. -->
            <span v-if="name.toLowerCase() === 'set-cookie'" class="response__kept">gardé</span>
          </dd>
        </template>
      </dl>
      <p v-if="setsCookie" class="response__info">
        Les cookies reçus rejoignent ceux de l'environnement : ils seront renvoyés aux requêtes
        suivantes vers ce domaine.
      </p>
    </template>
    <ResultAssertions v-else-if="tab === 'assertions'" :editor-key="editorKey" />
    <!-- Lot E (5.1-h) : ce qui est parti, valeurs tirées et extraites. -->
    <SentPanel v-else-if="tab === 'sent'" :editor-key="editorKey" />
    <TimelinePanel
      v-else-if="tab === 'timeline'"
      :timeline="outcome.response.timeline"
      :duration-check="durationCheck"
    />
  </section>
</template>

<style scoped>
.response {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.response__info {
  margin: 0;
  color: var(--color-muted);
}

.response__empty {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  padding: clamp(2rem, 10vh, 6rem) 1rem;
  text-align: center;
}

.response__empty svg {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.response__error {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
}

.response__error p {
  margin: 0;
}

.response__error-title {
  font-weight: 600;
  color: var(--color-danger);
}

.response__error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.response__error-hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.response__headers {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.25rem 1rem;
  margin: 0;
  font: var(--text-body) var(--font-mono);
}

.response__headers dt {
  font-weight: 600;
}

.response__headers dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.response__kept {
  margin-left: 0.375rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-accent-soft);
}
</style>
