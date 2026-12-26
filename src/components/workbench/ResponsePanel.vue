<script setup lang="ts">
/**
 * Onglets « Réponse », « Envoyé » et « Chronologie » (docs/plan-requete-allegee.md, RA7, RA8 ;
 * écrans 5.1-a, 5.1-b, 5.1-c, 5.1-h, 5.1-i), dans tous les états d'un envoi :
 *
 * - pendant l'envoi, la chronologie se remplit en direct dans « Réponse », phase par phase ;
 * - un échec réseau y dit sa cause et ses remèdes ; une erreur d'envoi (variable inconnue…) y
 *   propose son action (ER6) ;
 * - sinon la réponse reçue (`ReceivedResponse`), ou l'invitation à envoyer.
 *
 * La rangée d'onglets et les faits de l'envoi sont dans `ResultSide`.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import NetworkFailurePanel from "@/components/workbench/NetworkFailurePanel.vue";
import ReceivedResponse from "@/components/workbench/ReceivedResponse.vue";
import SentPanel from "@/components/workbench/SentPanel.vue";
import TimelinePanel from "@/components/workbench/TimelinePanel.vue";
import { useGuard } from "@/composables/useGuard";
import { durationLabel } from "@/lib/assertions";
import { awaitsOperation, stepServices } from "@/lib/flow";
import { stepTestOf } from "@/lib/tree";
import { useContractsStore } from "@/stores/contracts";
import { useInputStore } from "@/stores/input";
import { useResponseStore } from "@/stores/response";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";

const props = withDefaults(
  defineProps<{
    editorKey: string;
    tab: "response" | "sent" | "timeline";
    /** Temps écoulé de l'envoi en cours, compté par `ResultSide` (5.1-a). */
    elapsedMs?: number;
  }>(),
  { elapsedMs: 0 },
);
/** `assertions` : ouvrir leur onglet, depuis un échec montré au-dessus du corps. */
const emit = defineEmits<{ assertions: [] }>();

const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const inputs = useInputStore();
const response = useResponseStore();
const toasts = useToastStore();
const guard = useGuard();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const outcome = computed(() => editor.value?.outcome ?? null);
const failure = computed(() => editor.value?.sendFailure ?? null);

/** Assertion de durée évaluée, telle qu'envoyée, citée sous le total de la chronologie (5.1-c). */
const durationCheck = computed(() => {
  const evaluated = outcome.value?.assertions.find((a) => a.target === "responseTime");
  if (!evaluated) return null;
  const written = workbench
    .sentRequest(props.editorKey)
    ?.assertions.find((a) => a.id === evaluated.id);
  return written ? durationLabel(written) : evaluated.target;
});

/**
 * Étape dont l'adresse n'est pas écrite et dont la requête peut venir d'un contrat
 * (docs/plan-test-une-page.md, PT7 ; 4.3-b quater) : l'invitation dit quoi faire d'abord.
 */
const needsOperation = computed(() => {
  const draft = editor.value?.draft;
  if (!editor.value || !draft || !awaitsOperation(draft)) return false;
  const { projectId, path } = editor.value;
  return (
    stepServices(contracts.lists[projectId], draft.protocol === "soap").length > 0 &&
    stepTestOf(workbench.trees[projectId]?.tests ?? [], path) !== null
  );
});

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
  <div class="response">
    <template v-if="editor?.sending">
      <p v-if="tab === 'sent'" class="response__info">Envoi en cours…</p>
      <TimelinePanel
        v-else
        :timeline="null"
        :live="{ phases: response.phases[editorKey] ?? null, elapsedMs }"
      />
    </template>
    <template v-else-if="tab === 'sent'">
      <!-- Un échec réseau garde la requête préparée, masquée (E7). -->
      <p v-if="failure" class="response__info">
        {{
          failure.notSent
            ? `Rien n'est parti : la connexion à ${failure.host} a échoué avant l'envoi de la requête.`
            : `La requête est partie vers ${failure.host}, la réponse n'est pas arrivée.`
        }}
      </p>
      <SentPanel v-if="!failure || failure.sent" :editor-key="editorKey" />
    </template>
    <template v-else-if="tab === 'timeline'">
      <TimelinePanel
        v-if="failure || outcome"
        :timeline="outcome?.response.timeline ?? null"
        :failure="failure"
        :duration-check="durationCheck"
      />
      <p v-else class="response__info">Envoyez la requête pour voir où passe le temps.</p>
    </template>
    <NetworkFailurePanel v-else-if="failure" :failure="failure" :editor-key="editorKey" />
    <div v-else-if="editor?.sendError" class="response__error" role="alert">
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
    <ReceivedResponse
      v-else-if="outcome"
      :editor-key="editorKey"
      @assertions="emit('assertions')"
    />
    <div v-else class="response__empty">
      <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M5 8a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM5 11h22M10 16l3 3-3 3m6 0h5"
        />
      </svg>
      <p class="response__info">
        {{
          needsOperation
            ? "Choisissez une opération ou écrivez l'adresse, puis envoyez."
            : "Envoyez la requête pour voir la réponse."
        }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.response {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  min-height: 0;
}

.response__info {
  margin: 0;
  color: var(--color-muted);
}

.response__empty {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  padding: clamp(1rem, 10vh, 6rem) 1rem;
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
</style>
