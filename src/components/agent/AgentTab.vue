<script setup lang="ts">
/**
 * Propositions de l'agent (4.10-b depuis un contrat, 4.10-c depuis une exigence) : groupées par
 * opération ou par critère, cochées par défaut sauf celles que le cœur refuse (R2), « Voir »
 * montre les étapes. Rien n'est écrit avant « Créer N tests » ; « Annuler » reprend la création.
 * « Tout régénérer » est sous le « ⋯ » de la barre (docs/plan-meme-barre.md, MB1).
 */
import { computed, onMounted, ref, useId } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import {
  createLabel,
  generationSummary,
  proposalCount,
  proposalOf,
  stepSummary,
} from "@/lib/agent";
import { IpcError } from "@/lib/ipc";
import { useAgentStore } from "@/stores/agent";
import { useToastStore } from "@/stores/toasts";
import type { Proposal } from "@/types/ipc";

const props = defineProps<{ projectId: string; generation: string }>();

const agent = useAgentStore();
const toasts = useToastStore();
const crumbs = usePageCrumbs();
const titleId = useId();
const previewId = useId();
const error = ref<string | null>(null);
const shown = ref<string | null>(null);
const busy = ref(false);

onMounted(async () => {
  try {
    const g = await agent.ensure(props.generation);
    shown.value = g.proposals[0]?.id ?? null;
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  }
});

const g = computed(() => agent.generations[props.generation] ?? null);
const fromContract = computed(() => g.value?.source.kind === "contract");
/** Le contrat ou l'exigence d'où viennent les propositions. */
const from = computed(() => {
  const s = g.value?.source;
  const { projectId } = props;
  if (!s) return [crumbs.ofProject(projectId)];
  return s.kind === "contract"
    ? [crumbs.ofPage(s.title, { kind: "contract", projectId, path: s.path })]
    : [
        crumbs.ofPage(
          s.id,
          { kind: "requirement", projectId, id: s.id, folder: "" },
          `${s.id} ${s.title}`,
        ),
      ];
});
const menu = computed<MenuItem[]>(() =>
  g.value ? [{ id: "again", label: "Tout régénérer", disabled: agent.generating }] : [],
);
const count = computed(() => agent.chosen[props.generation]?.length ?? 0);
const preview = computed<Proposal | null>(() =>
  g.value && shown.value !== null ? proposalOf(g.value, shown.value) : null,
);

function proposals(ids: string[]): Proposal[] {
  const gen = g.value;
  if (!gen) return [];
  return ids.map((id) => proposalOf(gen, id)).filter((p): p is Proposal => p !== null);
}

async function create(): Promise<void> {
  busy.value = true;
  try {
    await agent.create(props.generation);
  } catch (caught) {
    toasts.showError(caught);
  } finally {
    busy.value = false;
  }
}

async function regenerate(): Promise<void> {
  try {
    await agent.regenerate(props.generation);
  } catch (caught) {
    toasts.showError(caught);
  }
}
</script>

<template>
  <section class="page agt" :aria-labelledby="titleId">
    <PageBar
      :title-id="titleId"
      title="Propositions de l'agent"
      :crumbs="from"
      :menu="menu"
      menu-label="Actions sur les propositions"
      help-label="Aide sur les propositions de l'agent"
      @menu="regenerate"
    >
      <template #facts>
        <BarFact v-if="g" :text="`${generationSummary(g)} · rangés dans « ${g.folder} »`" />
      </template>
      <template #actions>
        <BarFact v-if="agent.generating" text="◐ Génération…" tone="running" role="status" />
      </template>
      <template v-if="g" #help>
        <p>Rien n'est écrit avant « Créer ».</p>
        <p v-if="fromContract">
          Chaque test est rangé dans « {{ g.folder }} » ; ses valeurs viennent de l'environnement.
        </p>
        <p v-else>
          Proposé depuis les critères et les endpoints de l'exigence. Chaque test créé couvre son
          critère (« Couvre » rempli), dans « {{ g.folder }} ».
        </p>
        <p>Modèle : {{ g.model }}.</p>
      </template>
      <template #main>
        <BaseButton v-if="g" variant="primary" :disabled="count === 0 || busy" @click="create">{{
          createLabel(count)
        }}</BaseButton>
      </template>
    </PageBar>

    <div class="page__body">
      <p v-if="error" class="page__error" role="alert">{{ error }}</p>
      <p v-else-if="!g" class="page__muted">Chargement des propositions…</p>
      <template v-else>
        <section
          v-for="group in g.groups"
          :key="group.key"
          class="page__card agt__group"
          :aria-label="group.key === '' ? group.label : `${group.key} ${group.label}`"
        >
          <header class="page__head">
            <span v-if="group.key !== ''" :class="fromContract ? 'agt__op' : 'agt__chip'">{{
              group.key
            }}</span>
            <span class="agt__group-label">{{ group.label }}</span>
            <span class="page__end">{{ proposalCount(group.proposals.length) }}</span>
          </header>
          <p v-if="group.proposals.length === 0" class="page__muted agt__none">
            Aucune proposition pour ce critère.
          </p>
          <div
            v-for="p in proposals(group.proposals)"
            :key="p.id"
            class="agt__row"
            :class="{ 'agt__row--shown': shown === p.id }"
          >
            <input
              type="checkbox"
              :checked="agent.isChosen(g.id, p.id)"
              :disabled="p.problem !== undefined"
              :aria-label="`Créer ${p.name}`"
              @change="agent.toggle(g.id, p.id)"
            />
            <span class="agt__name">
              <span>{{ p.name }}</span>
              <span class="agt__route">{{ p.route }}</span>
              <span v-if="p.problem" class="page__error">Non créable : {{ p.problem }}</span>
            </span>
            <span class="agt__checks">{{ p.checks }}</span>
            <span class="agt__kind">{{ p.kind }}</span>
            <BaseButton
              variant="link"
              :aria-pressed="shown === p.id"
              :aria-label="`Voir ${p.name}`"
              @click="shown = p.id"
              >Voir</BaseButton
            >
          </div>
        </section>
        <section v-if="preview" class="page__card" :aria-labelledby="previewId">
          <header class="page__head">
            <span>Aperçu</span>
            <h3 :id="previewId" class="agt__group-label">{{ preview.name }}</h3>
          </header>
          <p v-if="preview.intent" class="agt__intent">{{ preview.intent }}</p>
          <ol class="agt__steps">
            <li v-for="(s, i) in preview.steps" :key="i" class="agt__step">
              <b>{{ i + 1 }} · {{ s.name }}</b>
              <code class="agt__code"
                >{{ s.method }} {{ "{" + "{baseUrl}" + "}" }}{{ s.path }}</code
              >
              <code v-if="s.body" class="agt__code agt__code--muted">{{ s.body }}</code>
              <span>{{
                stepSummary(
                  s.assertions.length,
                  s.extractions.map((e) => e.name),
                )
              }}</span>
            </li>
          </ol>
        </section>
      </template>
    </div>
  </section>
</template>

<style scoped>
.agt__op {
  font-family: var(--font-mono);
}

.page__head .agt__group-label {
  min-width: 0;
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-text);
}

.agt__none {
  padding: 0.625rem 1rem;
}

.agt__route {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.agt__chip,
.agt__kind {
  padding: 0 0.4rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-small);
  background-color: var(--color-chip);
}

.agt__row {
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, 16rem) 6.5rem 3.5rem;
  gap: 0.625rem;
  align-items: center;
  min-height: var(--control-lg);
  margin: 0;
  padding: 0.25rem 1rem;
}

.agt__row + .agt__row {
  border-top: 1px solid var(--color-border);
}

.agt__row--shown {
  background-color: var(--color-accent-soft);
}

.agt__name {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.agt__checks {
  overflow-wrap: anywhere;
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.agt__kind {
  justify-self: start;
}

.agt__intent {
  margin: 0;
  padding: 0.625rem 1rem 0;
}

.agt__steps {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0.875rem 1rem;
  list-style: none;
}

.agt__step {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.agt__step b {
  font-weight: 600;
}

.agt__code {
  overflow-wrap: anywhere;
  font: var(--text-small) var(--font-mono);
}

.agt__code--muted {
  color: var(--color-muted);
}
</style>
