<script setup lang="ts">
/**
 * Un test d'une campagne, à droite de la liste (docs/plan-recette-courte.md, RE5, RE7) : où il en est,
 * pourquoi il échoue et ses passages (6.3-c). Pendant une exécution, une étape manuelle qui attend se
 * répond sur place (4.6-c).
 */
import { computed, useId } from "vue";

import TestDetail from "@/components/campaigns/TestDetail.vue";
import TestDetailActions from "@/components/campaigns/TestDetailActions.vue";
import ManualAnswerCard from "@/components/manual/ManualAnswerCard.vue";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import type { LiveCampaign, TestPane } from "@/lib/campaignPage";
import { useCampaignsStore } from "@/stores/campaigns";
import type { FailureCategory } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  version: string;
  campaignId: string;
  environment: string;
  /** L'exécution en cours sur cet environnement. */
  live: LiveCampaign | null;
  test: TestPane;
}>();
const emit = defineEmits<{ answered: [] }>();

const campaigns = useCampaignsStore();
const guard = useGuard();
const titleId = useId();
/** L'étape manuelle qui attend, dans le run en cours. */
const waiting = computed(() =>
  props.live && props.test.waiting ? { runId: props.live.runId, ...props.test.waiting } : null,
);

function setCategory(category: FailureCategory): void {
  const { failure } = props.test;
  if (!failure) return;
  guard(() =>
    campaigns.setCategory(props.projectId, props.version, props.campaignId, failure, category),
  );
}
</script>

<template>
  <section class="page" :aria-labelledby="titleId">
    <PageBar heading="h3" :title-id="titleId" :title="test.name">
      <template #facts>
        <span v-if="test.version" class="page__chip">{{ test.version }}</span>
        <span class="pane__state" :class="`pane__state--${test.state.tone}`">
          <span aria-hidden="true">{{ `${test.state.mark} ` }}</span>{{ test.state.text }}
        </span>
      </template>
      <template #actions>
        <TestDetailActions :project-id="projectId" :path="test.path" :failure="test.failure" />
      </template>
    </PageBar>

    <div class="page__body">
      <template v-if="waiting">
        <ManualAnswerCard
          :key="`${waiting.runId}-${waiting.index}`"
          :run-id="waiting.runId"
          :index="waiting.index"
          :manual="waiting.manual"
          @answered="emit('answered')"
        />
        <p class="page__muted">Ce test attend ; les autres continuent.</p>
      </template>
      <TestDetail
        v-else
        :project-id="projectId"
        :cause="test.cause"
        :failure="test.failure"
        :covers="test.covers"
        :history="test.history"
        :history-title="`Historique sur ${environment}`"
        @category="setCategory"
      />
    </div>
  </section>
</template>

<style scoped>
.pane__state {
  font-size: var(--text-small);
  font-weight: 600;
}

.pane__state--success {
  color: var(--color-success);
}

.pane__state--danger {
  color: var(--color-danger);
}

.pane__state--muted {
  font-weight: 400;
  color: var(--color-muted);
}

.pane__state--running {
  color: var(--color-link);
}
</style>
