<script setup lang="ts">
/**
 * Tests à revoir du projet (6.6-e, IM3) : un groupe par cause (exigence modifiée, contrat
 * comparé), une ligne par test avec sa raison ; « Toujours valable » sur la ligne, ou dans la barre
 * pour la sélection. Les tests marqués continuent de s'exécuter (R7).
 */
import { computed, onMounted, ref, useId } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { causeTitle, folderOf, KIND_LABELS, methodOf, testsText, when } from "@/lib/review";
import { useReviewStore } from "@/stores/review";
import { useWindowsStore } from "@/stores/windows";
import type { ReviewCause } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const review = useReviewStore();
const windows = useWindowsStore();
const guard = useGuard();
const crumbs = usePageCrumbs();
const titleId = useId();
const from = computed(() => [crumbs.ofProject(props.projectId)]);
const selected = ref<string[]>([]);

const view = computed(() => review.viewOf(props.projectId));
const total = computed(() => view.value?.tests.length ?? 0);
/** Sélection encore marquée (un test levé ailleurs en sort). */
const chosen = computed(() => selected.value.filter((p) => view.value?.tests.includes(p)));

onMounted(() => {
  guard(() => review.load(props.projectId));
});

function toggle(path: string, on: boolean): void {
  selected.value = on
    ? [...new Set([...selected.value, path])]
    : selected.value.filter((p) => p !== path);
}

function valid(paths: string[]): void {
  guard(async () => {
    await review.stillValid(props.projectId, paths);
    selected.value = selected.value.filter((p) => !paths.includes(p));
  });
}

function openTest(path: string): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path }));
}

function openCause(cause: ReviewCause): void {
  guard(() =>
    windows.openSelection(
      cause.kind === "requirement"
        ? { kind: "requirement", projectId: props.projectId, id: cause.subject, folder: "" }
        : { kind: "contract", projectId: props.projectId, path: cause.subject },
    ),
  );
}

function causeLine(cause: ReviewCause): string {
  // La version est déjà dans le titre d'un contrat.
  const summary = cause.kind === "contract" ? cause.summary.replace(/^v\S+ · /, "") : cause.summary;
  return [summary, when(cause.at)].join(" · ");
}

/** Colonne de la méthode : seulement pour un groupe qui appelle des opérations. */
function hasMethod(cause: ReviewCause): boolean {
  return cause.tests.some((t) => t.endpoint !== undefined);
}
</script>

<template>
  <section class="page rev" :aria-labelledby="titleId">
    <PageBar
      :title-id="titleId"
      title="À revoir"
      :crumbs="from"
      help-label="Aide sur les tests à revoir"
    >
      <template #facts>
        <BarFact v-if="view" :text="`${testsText(total)} · ils s'exécutent toujours`" />
      </template>
      <template #help>
        <p>
          Une exigence ou un contrat a changé depuis que ces tests ont été écrits. Le repère se lève
          par « Toujours valable » ou en modifiant le test.
        </p>
      </template>
      <template #main>
        <BaseButton v-if="chosen.length > 0" variant="primary" @click="valid(chosen)"
          >Toujours valable · {{ chosen.length
          }}<span class="visually-hidden">{{
            chosen.length > 1 ? " sélectionnés" : " sélectionné"
          }}</span></BaseButton
        >
      </template>
    </PageBar>
    <div class="page__body">
      <p v-if="view && view.causes.length === 0" class="page__muted">Aucun test à revoir.</p>
      <div v-else-if="view" class="page__card">
        <section
          v-for="cause in view.causes"
          :key="cause.id"
          class="rev__group"
          :aria-label="`${KIND_LABELS[cause.kind]} ${causeTitle(cause)}`"
        >
          <header class="page__head">
            <h3 class="rev__kind">{{ KIND_LABELS[cause.kind] }}</h3>
            <button type="button" class="rev__subject" @click="openCause(cause)">
              {{ causeTitle(cause) }}
            </button>
            <span class="rev__what">{{ causeLine(cause) }}</span>
            <span class="page__end">{{ testsText(cause.tests.length) }}</span>
          </header>
          <table class="page__table rev__table">
            <thead class="visually-hidden">
              <tr>
                <th scope="col">Choisir</th>
                <th v-if="hasMethod(cause)" scope="col">Méthode</th>
                <th scope="col">Test</th>
                <th scope="col">Raison</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="t in cause.tests"
                :key="t.path"
                :class="{ 'rev__row--chosen': chosen.includes(t.path) }"
              >
                <td class="rev__check">
                  <input
                    type="checkbox"
                    :checked="chosen.includes(t.path)"
                    :aria-label="`Choisir ${t.name}`"
                    @change="toggle(t.path, ($event.target as HTMLInputElement).checked)"
                  />
                </td>
                <td v-if="hasMethod(cause)" class="rev__method">{{ methodOf(t) }}</td>
                <th scope="row">
                  <button type="button" class="rev__link" @click="openTest(t.path)">
                    {{ t.name }}
                  </button>
                  <span class="rev__folder">{{ folderOf(t.path) }}</span>
                </th>
                <td class="rev__reason">{{ t.reason }}</td>
                <td class="rev__action">
                  <BaseButton
                    variant="link"
                    :aria-label="`Toujours valable : ${t.name}`"
                    @click="valid([t.path])"
                    >Toujours valable</BaseButton
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rev__group + .rev__group {
  border-top: 1px solid var(--color-border);
}

.rev__what {
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-text);
}

.rev__row--chosen {
  background-color: var(--color-accent-soft);
}

.rev__folder {
  display: block;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.rev__reason {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.rev__subject,
.rev__link {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.rev__subject {
  font-size: var(--text-body);
  font-weight: 600;
}

.rev__subject:hover,
.rev__link:hover {
  text-decoration: underline;
}

.rev__check {
  width: 2rem;
}

.rev__method {
  width: 3.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  color: var(--color-muted);
}

.rev__action {
  width: 1%;
  white-space: nowrap;
  text-align: right;
}
</style>
