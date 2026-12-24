<script setup lang="ts">
/**
 * Section « Campagnes » d'un projet dans la barre latérale (6.3, V7 lot C1) : chaque validation
 * (produit et version métier), dépliée sur ses campagnes, puis les plans de test. Un clic ouvre la
 * validation (6.3-a), la campagne (6.3-c) ou le plan (6.3-e) ; « + » propose d'abord une campagne
 * (6.3-b), qui naît avec la validation qui lui manque. Un test ou un dossier glissé sur une campagne
 * ou un plan le rejoint (docs/plan-glisser-partout.md, GP4 ; sans glisser : « Ajouter à une
 * campagne ▸ » de son « ⋯ »). Dépliable comme toutes les sections (1.2-h) ; elle s'affiche dès la
 * première validation, ou depuis « Plus ».
 */
import { computed, onMounted, ref } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import SectionHeading from "@/components/ui/SectionHeading.vue";
import { useGuard } from "@/composables/useGuard";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import { vSpring } from "@/composables/useSpringOpen";
import { countLabel } from "@/lib/format";
import { useCampaignsStore } from "@/stores/campaigns";
import type { SelectionTarget } from "@/types/ipc";

const props = defineProps<{ projectId: string; projectName: string }>();

const campaigns = useCampaignsStore();
const guard = useGuard();
const expanded = ref(true);
/** Validations repliées (les autres montrent leurs campagnes). */
const folded = ref<Set<string>>(new Set());
const view = computed(() => campaigns.lists[props.projectId] ?? null);
const validations = computed(() => view.value?.validations ?? []);
const plans = computed(() => view.value?.plans ?? []);
const count = computed(() => validations.value.length + plans.value.length);

const STATES: Record<string, string> = {
  planned: "prévue",
  inProgress: "en cours",
  delivered: "livrée",
};

onMounted(() => {
  if (!(props.projectId in campaigns.lists)) guard(() => campaigns.load(props.projectId));
});

const items: MenuItem[] = [
  { id: "campaign", label: "Nouvelle campagne…", hint: "Des tests joués pour une version" },
  { id: "validation", label: "Nouvelle validation…", hint: "Un produit dans une version métier" },
  { id: "plan", label: "Nouveau plan de test", hint: "Une sélection réutilisable, facultative" },
];

function newCampaign(): void {
  expanded.value = true;
  guard(() => campaigns.startCampaign(props.projectId));
}

function onSelect(id: string): void {
  if (id === "campaign") newCampaign();
  else if (id === "plan") guard(() => campaigns.openPlan(props.projectId, null));
  else {
    expanded.value = true;
    campaigns.dialog = { kind: "newValidation", projectId: props.projectId, version: null };
  }
}

function toggle(version: string): void {
  const next = new Set(folded.value);
  if (next.has(version)) next.delete(version);
  else next.add(version);
  folded.value = next;
}

/** Des tests et des dossiers glissés sur une campagne ou un plan. */
const joining = useRecetteDrop(() => props.projectId);
const campaign = (version: string, id: string): SelectionTarget => ({
  kind: "campaign",
  version,
  id,
});
const plan = (id: string): SelectionTarget => ({ kind: "plan", id });
</script>

<template>
  <section
    class="camps"
    :class="{ 'band--open': expanded }"
    :aria-label="`Campagnes de ${projectName}`"
  >
    <SectionHeading
      icon="campaigns"
      title="Campagnes"
      :count="count"
      :expanded="expanded"
      @toggle="expanded = !expanded"
    >
      <BaseMenu
        :items="items"
        :label="`Ajouter aux campagnes de ${projectName}`"
        @select="onSelect"
      >
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="camps__tool"
            :aria-label="`Ajouter aux campagnes de ${projectName}`"
          >
            <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 2.5v7M2.5 6h7" />
            </svg>
          </button>
        </template>
      </BaseMenu>
    </SectionHeading>
    <ul v-if="expanded" class="camps__list">
      <template v-for="v in validations" :key="v.version">
        <li
          v-spring="
            folded.has(v.version)
              ? () => {
                  toggle(v.version);
                }
              : null
          "
          class="camps__item"
        >
          <button
            type="button"
            class="camps__chevron"
            :aria-expanded="!folded.has(v.version)"
            :aria-label="`${folded.has(v.version) ? 'Déplier' : 'Replier'} ${v.productName} ${v.versionNumber}`"
            @click="toggle(v.version)"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path :d="folded.has(v.version) ? 'M3.5 2 6.5 5 3.5 8' : 'M2 3.5 5 6.5 8 3.5'" />
            </svg>
          </button>
          <button
            type="button"
            class="camps__row camps__row--validation"
            :aria-label="`Validation de ${v.productName} ${v.versionNumber}, ${countLabel(v.campaigns.length, 'campagne', 'campagnes')}, ${STATES[v.state]}`"
            @click="guard(() => campaigns.openValidation(projectId, v.version, true))"
            @dblclick="guard(() => campaigns.openValidation(projectId, v.version))"
          >
            <span class="camps__name">{{ v.productName }} {{ v.versionNumber }}</span>
            {{ " " }}
            <span class="camps__count">{{ v.campaigns.length }}</span>
          </button>
        </li>
        <template v-if="!folded.has(v.version)">
          <li v-for="c in v.campaigns" :key="c.id">
            <button
              type="button"
              class="camps__row camps__row--campaign"
              :class="{ 'camps__row--drop': joining.isOver(campaign(v.version, c.id)) }"
              :aria-label="`Campagne ${c.name} de ${v.productName} ${v.versionNumber}`"
              @click="guard(() => campaigns.openCampaign(projectId, v.version, c.id, true))"
              @dblclick="guard(() => campaigns.openCampaign(projectId, v.version, c.id))"
              @dragover="joining.onDragOver($event, campaign(v.version, c.id))"
              @dragleave="joining.onDragLeave"
              @drop="joining.onDrop($event, campaign(v.version, c.id))"
            >
              <span class="camps__name">{{ c.name }}</span>
            </button>
          </li>
        </template>
      </template>
      <li v-for="p in plans" :key="`plan-${p.id}`">
        <button
          type="button"
          class="camps__row camps__row--plan"
          :class="{ 'camps__row--drop': joining.isOver(plan(p.id)) }"
          :aria-label="`Plan de test ${p.name}, ${countLabel(p.tests, 'test', 'tests')}`"
          @click="guard(() => campaigns.openPlan(projectId, p.id, true))"
          @dblclick="guard(() => campaigns.openPlan(projectId, p.id))"
          @dragover="joining.onDragOver($event, plan(p.id))"
          @dragleave="joining.onDragLeave"
          @drop="joining.onDrop($event, plan(p.id))"
        >
          <span class="camps__mark" aria-hidden="true">☰</span>
          <span class="camps__name">{{ p.name }}</span>
          {{ " " }}
          <span class="camps__count">{{ p.tests }}</span>
        </button>
      </li>
      <li v-if="validations.length === 0">
        <button type="button" class="camps__add" @click="newCampaign">+ Nouvelle campagne</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.camps__tool {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.camps__tool path,
.camps__chevron path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.camps__tool:hover,
.camps__chevron:hover {
  background: var(--tree-hover);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.camps__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.camps__list::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.camps__item {
  position: relative;
}

.camps__chevron {
  position: absolute;
  top: 0.125rem;
  left: calc(var(--tree-pad) + var(--tree-indent) * 2);
  z-index: 1;
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  margin-left: calc((var(--tree-lead) - 1.5rem) / 2);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.camps__row,
.camps__add {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0
    calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.camps__row--campaign {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 3 + var(--tree-lead) + var(--tree-gap));
}

.camps__row--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.camps__add {
  color: var(--color-link);
}

.camps__row:hover,
.camps__add:hover {
  background: var(--tree-hover);
}

.camps__row:focus-visible,
.camps__add:focus-visible,
.camps__tool:focus-visible,
.camps__chevron:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.camps__name {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.camps__count,
.camps__mark {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.camps__row--plan {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-gap));
}
</style>
