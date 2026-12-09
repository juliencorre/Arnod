<script setup lang="ts">
/**
 * Plan de test (6.3-e, V7 lot C1) : une sélection réutilisable, facultative, comme point de départ
 * d'une campagne. Un dossier coché en entier suit ses évolutions ; les autres tests sont choisis
 * à la main. « Utilisé par » liste les campagnes qui en partent.
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  planChosen,
  planRows,
  planSummary,
  resultLabel,
  togglePlanRow,
  type PlanRow,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TestPlanDraft } from "@/types/ipc";

const props = defineProps<{ projectId: string; planId: string | null }>();

const campaigns = useCampaignsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const nameId = useId();
const descriptionId = useId();
const view = computed(() =>
  props.planId === null ? null : campaigns.planOf(props.projectId, props.planId),
);
const draft = ref<TestPlanDraft>({ name: "", description: "", folders: [], tests: [] });
const nodes = computed(() => workbench.trees[props.projectId]?.nodes ?? []);
const rows = computed(() => planRows(nodes.value, draft.value));
const chosen = computed(() => planChosen(nodes.value, draft.value).length);
const dirty = computed(() => {
  const saved = view.value?.plan;
  if (!saved) return true;
  return JSON.stringify(saved) !== JSON.stringify(draft.value);
});

watch(
  () => view.value?.plan,
  (plan) => {
    if (plan) draft.value = { ...plan, folders: [...plan.folders], tests: [...plan.tests] };
  },
  { immediate: true },
);

onMounted(() => {
  guard(async () => {
    if (!(props.projectId in workbench.trees)) await workbench.loadProject(props.projectId);
    if (props.planId !== null) await campaigns.loadPlan(props.projectId, props.planId);
  });
});

function toggle(row: PlanRow): void {
  draft.value = { ...draft.value, ...togglePlanRow(draft.value, row) };
}

function save(): void {
  guard(() => campaigns.savePlan(props.projectId, props.planId, draft.value));
}

function useForCampaign(): void {
  const first = campaigns.lists[props.projectId]?.validations[0]?.version ?? "";
  campaigns.dialog = {
    kind: "newCampaign",
    projectId: props.projectId,
    version: first,
    plan: props.planId,
  };
}

function mark(row: PlanRow): string {
  if (row.state === "all" || row.state === "on") return "✓";
  if (row.state === "some") return "–";
  return "";
}

function detail(row: PlanRow): string {
  if (row.kind === "test") return "";
  if (row.state === "all")
    return `dossier entier · ${String(row.total)} test${row.total > 1 ? "s" : ""}`;
  if (row.state === "some") return `${String(row.chosen)} / ${String(row.total)} tests`;
  return `${String(row.total)} test${row.total > 1 ? "s" : ""}`;
}
</script>

<template>
  <div class="plan">
    <p class="plan__crumbs">Campagnes / {{ view?.plan.name ?? "Nouveau plan de test" }}</p>
    <header class="plan__head">
      <span class="plan__mark" aria-hidden="true">☰</span>
      <label :for="nameId" class="visually-hidden">Nom du plan de test</label>
      <input
        :id="nameId"
        v-model="draft.name"
        class="plan__name"
        type="text"
        placeholder="Nom du plan de test"
        autocomplete="off"
      />
      <span class="plan__muted">plan de test</span>
      <span class="plan__spacer" />
      <BaseButton v-if="planId !== null" :disabled="dirty" @click="useForCampaign">
        Utiliser pour une campagne
      </BaseButton>
      <BaseButton variant="primary" :disabled="!dirty || draft.name.trim() === ''" @click="save">
        {{ planId === null ? "Créer le plan" : "Enregistrer" }}
      </BaseButton>
      <BaseButton
        v-if="planId !== null"
        variant="link"
        @click="guard(() => campaigns.removePlan(projectId, planId ?? ''))"
      >
        Supprimer
      </BaseButton>
    </header>
    <label :for="descriptionId" class="visually-hidden">Description</label>
    <textarea
      :id="descriptionId"
      v-model="draft.description"
      class="plan__description"
      rows="2"
      placeholder="À quoi sert ce plan. Un dossier coché en entier suit ses évolutions : un test ajouté dans le dossier entre dans le plan."
    />
    <h3 class="plan__subtitle">
      Sélection <span class="plan__muted">{{ planSummary(chosen, draft) }}</span>
    </h3>
    <ul class="plan__tree" aria-label="Sélection du plan de test">
      <li v-for="row in rows" :key="row.path" class="plan__row" :style="{ '--depth': row.depth }">
        <label>
          <input
            type="checkbox"
            :checked="row.state === 'all' || row.state === 'on'"
            :indeterminate="row.state === 'some'"
            :disabled="row.locked"
            @change="toggle(row)"
          />
          <span class="visually-hidden">{{ mark(row) }}</span>
          <span :class="row.kind === 'folder' ? 'plan__folder' : 'plan__test'">{{ row.name }}</span>
          <span class="plan__muted">{{ detail(row) }}</span>
        </label>
      </li>
    </ul>
    <template v-if="view && view.usedBy.length > 0">
      <h3 class="plan__subtitle">Utilisé par</h3>
      <ul class="plan__uses">
        <li v-for="u in view.usedBy" :key="`${u.version}-${u.campaign}`">
          <button
            type="button"
            class="plan__link"
            @click="guard(() => campaigns.openCampaign(projectId, u.version, u.campaign))"
          >
            {{ u.title }}
          </button>
          <span class="plan__muted">
            {{
              u.results
                .filter((r) => r.last !== null)
                .map((r) => `${r.environment} ${resultLabel(r)}`)
                .join(" · ") || "jamais lancée"
            }}
          </span>
        </li>
      </ul>
    </template>
    <p class="plan__muted">
      Facultatif : une sélection réutilisable. Chaque campagne peut partir d'un plan puis ajuster
      ses tests sans modifier le plan.
    </p>
  </div>
</template>

<style scoped>
.plan {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.plan__crumbs,
.plan__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.plan__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.plan__mark {
  color: var(--color-accent);
}

.plan__name {
  box-sizing: border-box;
  min-width: 16rem;
  min-height: var(--control-md);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-title);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
}

.plan__description {
  box-sizing: border-box;
  width: 100%;
  max-width: 48rem;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
  resize: vertical;
}

.plan__name:focus-visible,
.plan__description:focus-visible,
.plan__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.plan__spacer {
  flex: 1;
}

.plan__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0.5rem 0 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.plan__tree,
.plan__uses {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.plan__row label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 1.75rem;
  padding-left: calc(var(--depth) * 1.25rem);
}

.plan__folder {
  font-weight: 600;
}

.plan__uses li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.plan__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.plan__link:hover {
  text-decoration: underline;
}
</style>
