<script setup lang="ts">
/**
 * Tests d'une nouvelle campagne (docs/plan-recette-courte.md, RE1, RE3 ; 6.3-b, 6.3-b bis, 4.9-c) :
 * une ligne dit ce qui sera joué ; « Choisir… » montre les autres façons de le désigner. Ce qui
 * n'existe pas encore (aucun plan, aucune étiquette, aucune autre campagne) n'est pas proposé. Demandée
 * pour un test, un dossier ou une sélection (docs/plan-glisser-partout.md, GP8), la fenêtre en part ; un
 * dossier est suivi tant qu'aucune case n'est touchée.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import TestChecks from "@/components/campaigns/TestChecks.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { ChoiceOption } from "@/components/ui/choice";
import ChoiceGroup from "@/components/ui/ChoiceGroup.vue";
import TagsField from "@/components/ui/TagsField.vue";
import { testChoices, testTagCounts } from "@/lib/campaigns";
import { countLabel } from "@/lib/format";
import { useCampaignsStore } from "@/stores/campaigns";
import { useWorkbenchStore } from "@/stores/workbench";
import type { CampaignProposal, NewCampaignSource } from "@/types/ipc";

type Kind = NewCampaignSource["kind"];

const props = defineProps<{
  projectId: string;
  /** Ce que le cœur répond pour la fenêtre, et la source qu'il a comptée. */
  proposal: CampaignProposal;
  counted: Kind;
  /** Ce qui empêche de créer la campagne, écrit dessous. */
  problem: string | null;
}>();
const source = defineModel<NewCampaignSource>("source", { required: true });
/** « Choisir… » a été demandé. */
const choosing = defineModel<boolean>("choosing", { required: true });

const campaigns = useCampaignsStore();
const workbench = useWorkbenchStore();
const ids = { label: useId(), problem: useId() };
const root = useTemplateRef<HTMLElement>("root");

const plans = computed(() => campaigns.lists[props.projectId]?.plans ?? []);
const nodes = computed(() => workbench.trees[props.projectId]?.nodes ?? []);
const tests = computed(() => testChoices(nodes.value));
const tagCounts = computed(() => testTagCounts(nodes.value));

// Chaque façon de choisir garde ce qu'on y a mis : passer de l'une à l'autre ne perd rien.
const kind = ref<Kind>(source.value.kind);
const plan = ref(source.value.kind === "plan" ? source.value.id : (plans.value[0]?.id ?? ""));
const other = ref("");
const tags = ref<string[]>([]);
/** Tests et dossiers pour lesquels la fenêtre a été ouverte, tels quels tant que rien n'est coché. */
const given = ref<string[] | null>(source.value.kind === "tests" ? source.value.paths : null);
const picked = ref<string[]>(testsUnder(given.value ?? []));

const options = computed<ChoiceOption<Kind>[]>(() => [
  { id: "all", label: "Tout le référentiel" },
  ...(plans.value.length > 0 ? [{ id: "plan" as const, label: "Un plan de test" }] : []),
  ...(tagCounts.value.length > 0 ? [{ id: "tags" as const, label: "Par étiquettes" }] : []),
  ...(props.proposal.campaigns.length > 0
    ? [{ id: "campaign" as const, label: "Comme une autre campagne" }]
    : []),
  ...(tests.value.length > 0 ? [{ id: "tests" as const, label: "À la main" }] : []),
]);

/** Tests choisis un par un ou par leur dossier, dans l'ordre du référentiel. */
function testsUnder(paths: string[]): string[] {
  return tests.value
    .map((test) => test.path)
    .filter((path) => paths.some((p) => path === p || path.startsWith(`${p}/`)));
}

/** Ce que joue la ligne repliée : « Tout le référentiel », « Plan « Paiements » », « Dossier « … » ». */
const summary = computed(() => {
  if (kind.value === "tests") {
    const [only = "", ...others] = given.value ?? [];
    if (others.length > 0) return "Sélection";
    const name = only.split("/").at(-1) ?? only;
    return tests.value.some((test) => test.path === only) ? name : `Dossier « ${name} »`;
  }
  const found = kind.value === "plan" ? plans.value.find((p) => p.id === plan.value) : undefined;
  return found ? `Plan « ${found.name} »` : "Tout le référentiel";
});

function count(id: Kind): string {
  if (id === "all") return countLabel(props.proposal.all, "test", "tests");
  if (id !== kind.value || id !== props.counted || props.proposal.tests === 0) return "";
  return countLabel(props.proposal.tests, "test", "tests");
}

// L'autre campagne dépend de la version : une autre version, et la première de la liste est reprise.
watch(
  () => props.proposal.campaigns,
  (list) => {
    if (!list.some((c) => c.id === other.value)) other.value = list[0]?.id ?? "";
    if (list.length === 0 && kind.value === "campaign") kind.value = "all";
  },
  { immediate: true },
);

watch([kind, plan, other, tags, picked], () => {
  switch (kind.value) {
    case "plan":
      source.value = { kind: "plan", id: plan.value };
      break;
    case "campaign":
      source.value = { kind: "campaign", id: other.value };
      break;
    case "tags":
      source.value = { kind: "tags", tags: tags.value };
      break;
    case "tests":
      source.value = { kind: "tests", paths: given.value ?? picked.value };
      break;
    default:
      source.value = { kind: "all" };
  }
});

function toggle(path: string, on: boolean): void {
  // Dans l'ordre du référentiel, quel que soit celui des clics.
  const kept = new Set(picked.value);
  if (on) kept.add(path);
  else kept.delete(path);
  given.value = null;
  picked.value = tests.value.map((t) => t.path).filter((p) => kept.has(p));
}

/** Choisi à la souris, « Par étiquettes » donne le curseur à son champ ; aux flèches, non. */
const pointed = ref(false);

async function choose(): Promise<void> {
  choosing.value = true;
  await nextTick();
  focus();
}

/** Le premier contrôle : « Choisir… », ou la réponse choisie. */
function focus(): void {
  root.value?.querySelector<HTMLElement>(":is(input:checked, button)")?.focus();
}

defineExpose({ focus });
</script>

<template>
  <div ref="root" class="tests" @pointerdown="pointed = true" @keydown="pointed = false">
    <template v-if="!choosing || options.length < 2">
      <span :id="ids.label" class="field-label">Tests</span>
      <div class="tests__line" role="group" :aria-labelledby="ids.label">
        <span>
          <strong>{{ summary }}</strong> · {{ countLabel(proposal.tests, "test", "tests") }}
        </span>
        <BaseButton v-if="!choosing" variant="link" @click="choose">Choisir…</BaseButton>
      </div>
    </template>
    <ChoiceGroup v-else v-model="kind" label="Tests" :options="options">
      <template #option="{ option }">
        <span>
          <span :class="{ tests__chosen: option.id === kind }">{{ option.label }}</span>
          {{ " " }}
          <span class="tests__count">{{ count(option.id) }}</span>
        </span>
      </template>
      <template #more="{ option }">
        <select v-if="option.id === 'plan'" v-model="plan" aria-label="Plan de test">
          <option v-for="p in plans" :key="p.id" :value="p.id">
            {{ p.name }} · {{ countLabel(p.tests, "test", "tests") }}
          </option>
        </select>
        <TagsField
          v-else-if="option.id === 'tags'"
          v-model="tags"
          label="Étiquettes"
          :counts="tagCounts"
          :unit="['test', 'tests']"
          :focused="pointed"
          :invalid="problem !== null"
          :describedby="problem !== null ? ids.problem : undefined"
        />
        <select v-else-if="option.id === 'campaign'" v-model="other" aria-label="Autre campagne">
          <option v-for="c in proposal.campaigns" :key="c.id" :value="c.id">
            {{ c.name }} · {{ countLabel(c.tests, "test", "tests") }}
          </option>
        </select>
        <TestChecks
          v-else-if="option.id === 'tests'"
          class="tests__checks"
          label="Tests du référentiel"
          :tests="tests"
          :checked="picked"
          @toggle="toggle"
        />
      </template>
    </ChoiceGroup>
    <p v-if="problem" :id="ids.problem" class="tests__problem" role="alert">{{ problem }}</p>
  </div>
</template>

<style scoped>
.tests {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.tests__line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: var(--control-md);
}

.tests__chosen {
  font-weight: 600;
}

.tests__count {
  color: var(--color-muted);
}

/* La liste défile : la fenêtre garde ses boutons à l'écran. */
.tests__checks {
  max-height: 13rem;
  padding: 0.5rem 0.75rem;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.tests__problem {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
