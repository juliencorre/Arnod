<script setup lang="ts">
/**
 * « Prononcer la décision » (6.5-c, V8 lot A, CS3) : Validée, avec réserves ou refusée ; si un
 * critère n'est pas atteint, « Validée » est indisponible (R2) et les écarts et les anomalies
 * ouvertes sont proposés en réserves, cochés. Le cœur contrôle et produit le PV (6.5-d).
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { useGuard } from "@/composables/useGuard";
import { DECISION_HINTS, DECISION_LABELS, exitSummary, missedText } from "@/lib/decision";
import { useCampaignsStore } from "@/stores/campaigns";
import { useDecisionsStore } from "@/stores/decisions";
import type { DecisionKind, Reserve } from "@/types/ipc";

const decisions = useDecisionsStore();
const campaigns = useCampaignsStore();
const guard = useGuard();
const commentId = useId();
const addId = useId();

const target = computed(() => decisions.dialog);
const view = computed(() =>
  target.value ? decisions.exitOf(target.value.projectId, target.value.version) : null,
);
const title = computed(() =>
  target.value ? campaigns.validationTitle(target.value.projectId, target.value.version) : "",
);

const KINDS: DecisionKind[] = ["validated", "withReserves", "refused"];
const choice = ref<DecisionKind>("withReserves");
const reserves = ref<(Reserve & { kept: boolean })[]>([]);
const added = ref("");
const comment = ref("");
const busy = ref(false);

watch(
  view,
  (current, previous) => {
    if (!current || previous) return;
    choice.value = current.allowed[0] ?? "withReserves";
    reserves.value = current.proposed.map((r) => ({ ...r, kept: true }));
    added.value = "";
    comment.value = "";
  },
  { immediate: true },
);

function addReserve(): void {
  const text = added.value.trim();
  if (text === "") return;
  reserves.value.push({ text, anomaly: null, kept: true });
  added.value = "";
}

function close(): void {
  decisions.dialog = null;
}

function submit(): void {
  const t = target.value;
  if (!t || busy.value) return;
  busy.value = true;
  guard(async () => {
    try {
      await decisions.decide(t.projectId, t.version, {
        decision: choice.value,
        reserves:
          choice.value === "validated"
            ? []
            : reserves.value
                .filter((r) => r.kept)
                .map((r) => ({ text: r.text, anomaly: r.anomaly })),
        comment: comment.value,
      });
    } finally {
      busy.value = false;
    }
  });
}
</script>

<template>
  <BaseDialog
    :open="target !== null && view !== null"
    :title="`Décision de recette — ${title}`"
    :description="view ? `sur ${view.environment ?? '—'} · ${exitSummary(view)}` : undefined"
    @close="close"
  >
    <form v-if="view" id="decision-dialog" class="dec" @submit.prevent="submit">
      <fieldset class="dec__choices">
        <legend class="visually-hidden">Décision</legend>
        <label
          v-for="k in KINDS"
          :key="k"
          class="dec__choice"
          :class="{ 'dec__choice--off': !view.allowed.includes(k) }"
        >
          <input
            v-model="choice"
            type="radio"
            name="decision"
            :value="k"
            :disabled="!view.allowed.includes(k)"
          />
          <span class="dec__name">{{ DECISION_LABELS[k] }}</span>
          <span class="dec__hint">
            {{ !view.allowed.includes(k) ? missedText(view) : DECISION_HINTS[k] }}
          </span>
        </label>
      </fieldset>

      <section v-if="choice !== 'validated'" class="dec__section" aria-labelledby="dec-reserves">
        <h3 id="dec-reserves" class="dec__label">Réserves · reprises des critères</h3>
        <ul class="dec__reserves">
          <li v-for="(r, i) in reserves" :key="i">
            <label class="dec__reserve">
              <input v-model="r.kept" type="checkbox" />
              <span>{{ r.text }}</span>
            </label>
          </li>
        </ul>
        <div class="dec__add">
          <label :for="addId" class="visually-hidden">Nouvelle réserve</label>
          <input
            :id="addId"
            v-model="added"
            type="text"
            placeholder="Nouvelle réserve"
            @keydown.enter.prevent="addReserve"
          />
          <BaseButton variant="link" :disabled="added.trim() === ''" @click="addReserve">
            + Ajouter une réserve
          </BaseButton>
        </div>
      </section>

      <div class="dec__section">
        <label :for="commentId" class="dec__label">Commentaire</label>
        <textarea :id="commentId" v-model="comment" rows="3" />
      </div>
    </form>
    <template #footer>
      <p class="dec__note">Le PV se signe hors d'Arnod, puis se rattache à la validation.</p>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton variant="primary" type="submit" form="decision-dialog" :disabled="busy">
        Produire le PV de recette
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.dec {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.dec__choices {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.dec__choice {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.dec__choice:has(input:checked) {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.dec__choice--off {
  color: var(--color-subtle);
  cursor: default;
}

.dec__name {
  font-weight: 600;
}

.dec__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.dec__section {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.dec__label {
  margin: 0;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.dec__reserves {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dec__reserve {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.dec__add {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.dec__add input {
  flex: 1;
  min-width: 12rem;
}

.dec__note {
  flex: 1;
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
