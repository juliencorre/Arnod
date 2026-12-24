<script setup lang="ts">
/**
 * Plan de test (6.3-e, V7 lot C1), sous la barre commune : une sélection réutilisable, facultative,
 * comme point de départ d'une campagne. Un dossier coché en entier suit ses évolutions ; les autres
 * tests sont choisis à la main. « Utilisé par » liste les campagnes qui en partent.
 *
 * L'action principale est ce qui reste à faire : créer le plan, enregistrer ses changements, sinon
 * l'utiliser pour une campagne.
 *
 * Un test ou un dossier déposé sur la page rejoint le plan, aussitôt enregistré ; ce que l'on n'a pas
 * encore enregistré reste (docs/plan-glisser-partout.md, GP4).
 */
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import DropFrame from "@/components/ui/DropFrame.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import {
  followPlan,
  planChosen,
  planRows,
  planSummary,
  resultLabel,
  togglePlanRow,
  type PlanRow,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useWorkbenchStore } from "@/stores/workbench";
import type { SelectionTarget, TestPlanDraft } from "@/types/ipc";

const props = defineProps<{ projectId: string; planId: string | null }>();

const campaigns = useCampaignsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const ids = { title: useId(), description: useId(), selection: useId(), uses: useId() };
const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
/** Nom d'un plan nouveau, saisi dans la barre. */
const entry = useTemplateRef<HTMLInputElement>("entry");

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
  (plan, before) => {
    if (plan) draft.value = followPlan(draft.value, before ?? draft.value, plan);
  },
  { immediate: true },
);

onMounted(() => {
  if (props.planId === null) entry.value?.focus();
  guard(async () => {
    if (!(props.projectId in workbench.trees)) await workbench.loadProject(props.projectId);
    if (props.planId !== null) await campaigns.loadPlan(props.projectId, props.planId);
  });
});

// --- Barre --------------------------------------------------------------------------------------

const menu = computed<MenuItem[]>(() =>
  props.planId === null
    ? []
    : [
        { id: "rename", label: "Renommer", shortcut: "F2" },
        { id: "remove", label: "Supprimer", tone: "danger", separatorBefore: true },
      ],
);

function onMenu(id: string): void {
  const planId = props.planId;
  if (id === "rename") bar.value?.rename();
  else if (planId !== null) guard(() => campaigns.removePlan(props.projectId, planId));
}

function save(): void {
  guard(() => campaigns.savePlan(props.projectId, props.planId, draft.value));
}

function useForCampaign(): void {
  const plan = props.planId;
  if (plan !== null) guard(() => campaigns.startCampaign(props.projectId, { plan }));
}

// --- Sélection ----------------------------------------------------------------------------------

const drop = useRecetteDrop(() => props.projectId);
const target = computed<SelectionTarget>(() => ({ kind: "plan", id: props.planId ?? "" }));

/** Un plan pas encore créé ne reçoit rien : il n'a ni nom ni fichier. */
function onDragOver(event: DragEvent): void {
  if (props.planId !== null) drop.onDragOver(event, target.value);
}

function toggle(row: PlanRow): void {
  draft.value = { ...draft.value, ...togglePlanRow(draft.value, row) };
}

function detail(row: PlanRow): string {
  if (row.kind === "test") return "";
  const tests = `${String(row.total)} test${row.total > 1 ? "s" : ""}`;
  if (row.state === "all") return `dossier entier · ${tests}`;
  return row.state === "some" ? `${String(row.chosen)} / ${tests}` : tests;
}

function usage(results: Parameters<typeof resultLabel>[0][]): string {
  const played = results.filter((r) => r.last !== null);
  return played.map((r) => `${r.environment} ${resultLabel(r)}`).join(" · ") || "jamais lancée";
}
</script>

<template>
  <section
    class="page plan"
    :aria-labelledby="ids.title"
    @dragover="onDragOver"
    @dragleave="drop.onDragLeave"
    @drop="drop.onDrop($event, target)"
  >
    <DropFrame
      v-if="drop.isOver(target)"
      :text="`Déposez pour ajouter au plan « ${draft.name} »`"
      detail="Joué par les campagnes qui en partent"
    />
    <PageBar
      ref="bar"
      :title-id="ids.title"
      :title="planId === null ? 'Nouveau plan de test' : draft.name"
      :editable="planId === null ? undefined : 'Nom du plan de test'"
      :crumbs="[{ label: 'Campagnes' }]"
      :menu="menu"
      :menu-label="`Actions sur le plan de test ${draft.name}`"
      help-label="Aide sur les plans de test"
      @rename="draft.name = $event"
      @menu="onMenu"
    >
      <template v-if="planId === null" #title>
        <input
          ref="entry"
          v-model="draft.name"
          class="plan__entry"
          type="text"
          autocomplete="off"
          aria-label="Nom du plan de test"
          placeholder="Nom du plan de test"
        />
      </template>
      <template #facts="{ narrow }">
        <BarFact v-if="!narrow" :text="`plan de test · ${chosen} test${chosen > 1 ? 's' : ''}`" />
      </template>
      <template #help>
        <p>
          Un plan est facultatif : chaque campagne peut en partir, puis ajuster ses tests sans le
          modifier.
        </p>
        <p>
          Un dossier coché en entier suit ses évolutions : un test ajouté dans le dossier entre dans
          le plan.
        </p>
      </template>
      <template #main>
        <BaseButton
          v-if="dirty"
          variant="primary"
          :disabled="draft.name.trim() === ''"
          @click="save"
          >{{ planId === null ? "Créer le plan" : "Enregistrer" }}</BaseButton
        >
        <BaseButton v-else variant="primary" @click="useForCampaign"
          >Utiliser pour une campagne</BaseButton
        >
      </template>
    </PageBar>

    <div class="page__body">
      <label :for="ids.description" class="visually-hidden">Description</label>
      <textarea
        :id="ids.description"
        v-model="draft.description"
        class="plan__description"
        rows="2"
        placeholder="À quoi sert ce plan"
      />
      <div class="plan__columns">
        <section class="plan__part plan__part--main" :aria-labelledby="ids.selection">
          <h3 :id="ids.selection" class="page__part">
            Sélection <span class="page__count">{{ planSummary(chosen, draft) }}</span>
          </h3>
          <ul class="page__card plan__tree" :aria-labelledby="ids.selection">
            <li v-for="row in rows" :key="row.path" class="plan__row">
              <label :style="{ '--depth': row.depth }">
                <input
                  type="checkbox"
                  :checked="row.state === 'all' || row.state === 'on'"
                  :indeterminate="row.state === 'some'"
                  :disabled="row.locked"
                  @change="toggle(row)"
                />
                <span :class="{ plan__folder: row.kind === 'folder' }">{{ row.name }}</span>
                <span class="page__end plan__quiet">{{ detail(row) }}</span>
              </label>
            </li>
          </ul>
        </section>
        <section
          v-if="view && view.usedBy.length > 0"
          class="plan__part"
          :aria-labelledby="ids.uses"
        >
          <h3 :id="ids.uses" class="page__part">
            Utilisé par <span class="page__count">{{ view.usedBy.length }}</span>
          </h3>
          <ul class="page__card plan__uses" :aria-labelledby="ids.uses">
            <li v-for="u in view.usedBy" :key="`${u.version}-${u.campaign}`">
              <button
                type="button"
                class="link"
                @click="guard(() => campaigns.openCampaign(projectId, u.version, u.campaign))"
              >
                {{ u.title }}
              </button>
              <span class="plan__quiet">{{ usage(u.results) }}</span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Porte le cadre d'un dépôt. */
.plan {
  position: relative;
}

.plan__entry {
  box-sizing: border-box;
  width: 100%;
  font-weight: 600;
}

.plan__description {
  box-sizing: border-box;
  width: 100%;
  max-width: 48rem;
  resize: vertical;
}

/* La sélection, puis ce qui l'utilise ; à l'étroit, dessous. */
.plan__columns {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1rem 1.5rem;
}

.plan__part {
  display: flex;
  flex: 1 1 16rem;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.plan__part--main {
  flex: 3 1 24rem;
}

.plan__tree,
.plan__uses {
  margin: 0;
  padding: 0;
  list-style: none;
}

.plan__row label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-md);
  padding: 0 1rem 0 calc(1rem + var(--depth) * 1.25rem);
}

.plan__row + .plan__row,
.plan__uses li + li {
  border-top: 1px solid var(--color-border);
}

.plan__folder {
  font-weight: 600;
}

.plan__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.plan__uses li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 0.5rem 1rem;
}
</style>
