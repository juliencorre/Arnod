<script setup lang="ts">
/**
 * Bandeau « ⟲ À revoir » d'un test marqué (6.6-b, IM3), dans l'onglet du test et l'éditeur de
 * ses étapes : ce qui a changé, « Toujours valable », et « Comparer » (le contrat comparé) ou
 * « Voir l'exigence ».
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { bannerText } from "@/lib/review";
import { useReviewStore } from "@/stores/review";
import { useWindowsStore } from "@/stores/windows";

const props = defineProps<{ projectId: string; path: string }>();

const review = useReviewStore();
const windows = useWindowsStore();
const guard = useGuard();
review.ensure(props.projectId);

const marks = computed(() => review.marksOf(props.projectId, props.path));
const first = computed(() => marks.value[0] ?? null);
const tests = computed(() => [...new Set(marks.value.map((m) => m.test.path))]);

function valid(): void {
  guard(() => review.stillValid(props.projectId, tests.value));
}

function compare(): void {
  const mark = first.value;
  if (!mark) return;
  guard(() =>
    windows.openSelection(
      mark.cause.kind === "contract"
        ? { kind: "contract", projectId: props.projectId, path: mark.cause.subject }
        : { kind: "requirement", projectId: props.projectId, id: mark.cause.subject, folder: "" },
    ),
  );
}
</script>

<template>
  <div v-if="first" class="review-banner" role="note">
    <p class="review-banner__text">
      <span aria-hidden="true">⟲</span> <strong>À revoir</strong> ·
      {{ bannerText(first.cause, first.test) }}
      <span v-if="marks.length > 1" class="review-banner__more">
        (+{{ marks.length - 1 }} autre{{ marks.length > 2 ? "s" : "" }} raison{{
          marks.length > 2 ? "s" : ""
        }})
      </span>
    </p>
    <BaseButton @click="valid">Toujours valable</BaseButton>
    <BaseButton @click="compare">
      {{ first.cause.kind === "contract" ? "Comparer" : "Voir l'exigence" }}
    </BaseButton>
  </div>
</template>

<style scoped>
/* À l'étroit, les actions passent sous la raison. */
.review-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.75rem;
  border-radius: var(--radius-md);
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.review-banner__text {
  flex: 1 1 18rem;
  min-width: 0;
  margin: 0;
}

.review-banner__more {
  color: var(--color-text);
}
</style>
