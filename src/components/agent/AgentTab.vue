<script setup lang="ts">
/**
 * Propositions de l'agent (4.10-b depuis un contrat, 4.10-c depuis une exigence) : groupées par
 * opération ou par critère, cochées par défaut sauf celles que le cœur refuse (R2), « Voir »
 * montre les étapes. Rien n'est écrit avant « Créer N tests » ; « Annuler » reprend la création.
 */
import { computed, onMounted, ref } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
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
const title = computed(() => {
  const s = g.value?.source;
  if (!s) return "";
  return s.kind === "contract" ? "Propositions de l'agent" : `${s.id} · ${s.title}`;
});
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
  <section class="agt" aria-labelledby="agt-title">
    <p v-if="error" class="agt__error" role="alert">{{ error }}</p>
    <template v-else-if="g">
      <header class="agt__head">
        <div class="agt__titles">
          <h2 id="agt-title" class="agt__title">{{ title }}</h2>
          <p class="agt__muted">{{ generationSummary(g) }} · {{ g.model }}</p>
        </div>
        <span class="agt__spacer" />
        <BaseButton :disabled="agent.generating" @click="regenerate">
          {{ agent.generating ? "Génération…" : "Tout régénérer" }}
        </BaseButton>
        <BaseButton variant="primary" :disabled="count === 0 || busy" @click="create">
          {{ createLabel(count) }}
        </BaseButton>
      </header>
      <p class="agt__note">
        <template v-if="fromContract">
          Rien n'est écrit avant « Créer ». Chaque test est rangé dans « {{ g.folder }} » ; les
          valeurs viennent de l'environnement.
        </template>
        <template v-else>
          Proposé par l'agent depuis les critères et les endpoints de l'exigence. Chaque test créé
          couvre son critère (« Couvre » rempli), dans « {{ g.folder }} ».
        </template>
      </p>
      <section
        v-for="group in g.groups"
        :key="group.key"
        class="agt__group"
        :aria-label="group.key === '' ? group.label : `${group.key} ${group.label}`"
      >
        <header class="agt__group-head">
          <span v-if="group.key !== '' && fromContract" class="agt__op">{{ group.key }}</span>
          <span v-else-if="group.key !== ''" class="agt__chip">{{ group.key }}</span>
          <span class="agt__group-label">{{ group.label }}</span>
          <span class="agt__spacer" />
          <span class="agt__muted">{{ proposalCount(group.proposals.length) }}</span>
        </header>
        <p v-if="group.proposals.length === 0" class="agt__none">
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
            <span class="agt__muted">{{ p.route }}</span>
            <span v-if="p.problem" class="agt__problem">Non créable : {{ p.problem }}</span>
          </span>
          <span class="agt__checks">{{ p.checks }}</span>
          <span v-if="p.kind" class="agt__kind">{{ p.kind }}</span>
          <BaseButton
            variant="link"
            :aria-pressed="shown === p.id"
            :aria-label="`Voir ${p.name}`"
            @click="shown = p.id"
            >Voir</BaseButton
          >
        </div>
      </section>
      <section v-if="preview" class="agt__group" aria-labelledby="agt-preview">
        <header class="agt__group-head">
          <span class="agt__label">Aperçu</span>
          <span id="agt-preview" class="agt__group-label">{{ preview.name }}</span>
        </header>
        <p v-if="preview.intent" class="agt__intent">{{ preview.intent }}</p>
        <ol class="agt__steps">
          <li v-for="(s, i) in preview.steps" :key="i" class="agt__step">
            <b>{{ i + 1 }} · {{ s.name }}</b>
            <code class="agt__code">{{ s.method }} {{ "{" + "{baseUrl}" + "}" }}{{ s.path }}</code>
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
    <p v-else class="agt__muted">Chargement des propositions…</p>
  </section>
</template>

<style scoped>
.agt {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.agt__head,
.agt__group-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.agt__titles {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}

.agt__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.agt__spacer {
  flex: 1;
}

.agt__muted,
.agt__note {
  margin: 0;
  color: var(--color-muted);
}

.agt__error,
.agt__problem {
  margin: 0;
  color: var(--color-danger);
}

.agt__group {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.agt__group-head {
  min-height: var(--control-lg);
  padding: 0 1rem;
  border-bottom: 1px solid var(--color-border);
}

.agt__label,
.agt__op {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.agt__op {
  font-family: var(--font-mono);
  text-transform: none;
}

.agt__chip,
.agt__kind {
  padding: 0 0.4rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-small);
  background-color: var(--color-chip);
}

.agt__group-label {
  min-width: 0;
}

.agt__row {
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, 16rem) 6.5rem 3.5rem;
  gap: 0.625rem;
  align-items: center;
  min-height: 2.5rem;
  margin: 0;
  padding: 0.25rem 1rem;
}

.agt__row + .agt__row {
  border-top: 1px solid var(--color-border);
}

.agt__none {
  margin: 0;
  padding: 0.625rem 1rem;
  color: var(--color-muted);
}

.agt__row--shown {
  background-color: var(--color-accent-soft);
}

.agt__name {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.agt__name .agt__muted {
  font-size: var(--text-small);
}

.agt__checks {
  overflow: hidden;
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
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
