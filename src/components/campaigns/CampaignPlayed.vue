<script setup lang="ts">
/**
 * « Modifier » : les tests joués sur l'environnement montré (docs/plan-recette-courte.md, RE6 ;
 * 6.3-c ter). Un test décoché n'y est plus joué, il le reste ailleurs ; un test qui n'existe plus se
 * retire de la campagne.
 */
import { computed, ref, useId } from "vue";

import TestChecks from "@/components/campaigns/TestChecks.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import type { TestChoice } from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import type { CampaignView } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  version: string;
  campaignId: string;
  view: CampaignView;
}>();
const emit = defineEmits<{ done: [] }>();

const campaigns = useCampaignsStore();
const guard = useGuard();
const titleId = useId();

/** Exclusions demandées que le cœur n'a pas encore rendues : deux clics à la suite se cumulent. */
const asked = ref<string[] | null>(null);
let sending = 0;
const excluded = computed(
  () =>
    asked.value ??
    props.view.tests
      .filter((test) => test.excluded.includes(props.view.environment))
      .map((test) => test.path),
);
const played = computed(() =>
  props.view.tests.map((test) => test.path).filter((path) => !excluded.value.includes(path)),
);
const tests = computed(() =>
  props.view.tests.map(({ path, name, version }): TestChoice => ({
    path,
    name,
    version,
    note: excluded.value.includes(path) ? `exclu de ${props.view.environment}` : undefined,
  })),
);

function toggle(path: string, on: boolean): void {
  const { environment } = props.view;
  const next = on ? excluded.value.filter((p) => p !== path) : [...excluded.value, path];
  asked.value = next;
  sending += 1;
  guard(async () => {
    try {
      await campaigns.edit(props.projectId, props.version, props.campaignId, {
        excluded: { environment, tests: next },
      });
    } finally {
      sending -= 1;
      if (sending === 0) asked.value = null;
    }
  });
}

function drop(path: string): void {
  guard(() => campaigns.edit(props.projectId, props.version, props.campaignId, { drop: path }));
}
</script>

<template>
  <section class="page" :aria-labelledby="titleId">
    <PageBar
      heading="h3"
      :title-id="titleId"
      :title="`Tests joués sur ${view.environment}`"
      help-label="Aide sur les tests joués"
    >
      <template #facts>
        <span class="page__muted">{{ played.length }} sur {{ tests.length }}</span>
      </template>
      <template #actions>
        <BaseButton @click="emit('done')">Terminé</BaseButton>
      </template>
      <template #help>
        <p>Un test décoché n'est plus joué sur {{ view.environment }} ; il le reste ailleurs.</p>
      </template>
    </PageBar>

    <div class="page__body">
      <TestChecks
        class="played__checks"
        :label="`Tests joués sur ${view.environment}`"
        :tests="tests"
        :checked="played"
        @toggle="toggle"
      />
      <ul v-if="view.missing.length > 0" class="played__missing">
        <li v-for="path in view.missing" :key="path">
          <span class="played__gone">{{ path }} : n'existe plus dans le référentiel</span>
          <button
            type="button"
            class="link page__end"
            :aria-label="`Retirer ${path} de la campagne`"
            @click="drop(path)"
          >
            Retirer
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* La note au bord droit reste à portée de regard du test qu'elle précise. */
.played__checks,
.played__missing {
  max-width: 35rem;
}

.played__missing {
  margin: 0;
  padding: 0.5rem 0 0;
  border-top: 1px solid var(--color-border);
  list-style: none;
}

.played__missing li {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-height: var(--control-sm);
}

.played__gone {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-muted);
}
</style>
