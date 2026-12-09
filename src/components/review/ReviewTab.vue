<script setup lang="ts">
/**
 * Tests à revoir du projet (6.6-e, IM3) : un groupe par cause (exigence modifiée, contrat
 * comparé), une ligne par test avec sa raison ; « Toujours valable » sur la ligne ou pour la
 * sélection. Les tests marqués continuent de s'exécuter (R7).
 */
import { computed, onMounted, ref } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { causeTitle, folderOf, KIND_LABELS, methodOf, testsText, when } from "@/lib/review";
import { useReviewStore } from "@/stores/review";
import { useWindowsStore } from "@/stores/windows";
import type { ReviewCause } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const review = useReviewStore();
const windows = useWindowsStore();
const guard = useGuard();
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
  return [summary, when(cause.at), testsText(cause.tests.length)].join(" · ");
}

/** Colonne de la méthode : seulement pour un groupe qui appelle des opérations. */
function hasMethod(cause: ReviewCause): boolean {
  return cause.tests.some((t) => t.endpoint !== undefined);
}
</script>

<template>
  <section class="rev" aria-labelledby="rev-title">
    <header class="rev__head">
      <h2 id="rev-title" class="rev__title">À revoir · {{ testsText(total) }}</h2>
      <span class="rev__spacer" />
      <BaseButton variant="primary" :disabled="chosen.length === 0" @click="valid(chosen)">
        Toujours valable<template v-if="chosen.length > 0">
          · {{ chosen.length }} {{ chosen.length > 1 ? "sélectionnés" : "sélectionné" }}</template
        >
      </BaseButton>
    </header>
    <p class="rev__note">
      Ils s'exécutent toujours. Le repère se lève par « Toujours valable » ou en modifiant le test.
    </p>
    <p v-if="view && view.causes.length === 0" class="rev__empty">Aucun test à revoir.</p>
    <section
      v-for="cause in view?.causes ?? []"
      :key="cause.id"
      class="rev__group"
      :aria-label="`${KIND_LABELS[cause.kind]} ${causeTitle(cause)}`"
    >
      <p class="rev__kind">{{ KIND_LABELS[cause.kind] }}</p>
      <div class="rev__cause">
        <button type="button" class="rev__subject" @click="openCause(cause)">
          {{ causeTitle(cause) }}
        </button>
        <span class="rev__muted">{{ causeLine(cause) }}</span>
      </div>
      <table class="rev__table">
        <thead class="rev__sr">
          <tr>
            <th scope="col">Choisir</th>
            <th v-if="hasMethod(cause)" scope="col">Méthode</th>
            <th scope="col">Test</th>
            <th scope="col">Dossier</th>
            <th scope="col">Raison</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in cause.tests" :key="t.path" class="rev__row">
            <td class="rev__check">
              <input
                type="checkbox"
                :checked="chosen.includes(t.path)"
                :aria-label="`Choisir ${t.name}`"
                @change="toggle(t.path, ($event.target as HTMLInputElement).checked)"
              />
            </td>
            <td v-if="hasMethod(cause)" class="rev__method">{{ methodOf(t) }}</td>
            <th scope="row" class="rev__name">
              <button type="button" class="rev__link" @click="openTest(t.path)">
                <span class="rev__mark" aria-hidden="true">⟲</span>
                {{ t.name }}
              </button>
            </th>
            <td class="rev__muted">{{ folderOf(t.path) }}</td>
            <td class="rev__reason">{{ t.reason }}</td>
            <td class="rev__action">
              <BaseButton @click="valid([t.path])">Toujours valable</BaseButton>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </section>
</template>

<style scoped>
.rev {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.rev__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.rev__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.rev__spacer {
  flex: 1;
}

.rev__note,
.rev__empty,
.rev__muted {
  margin: 0;
  color: var(--color-muted);
}

.rev__group {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding-top: 0.5rem;
}

.rev__kind {
  margin: 0;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.rev__cause {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}

.rev__subject,
.rev__link {
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.rev__subject {
  font-weight: 600;
}

.rev__subject:hover,
.rev__link:hover {
  text-decoration: underline;
}

.rev__table {
  width: 100%;
  border-collapse: collapse;
}

.rev__row td,
.rev__row th {
  height: var(--control-lg);
  padding: 0 0.5rem;
  border-top: 1px solid var(--color-border);
  font-weight: 400;
  text-align: left;
  vertical-align: middle;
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

.rev__mark {
  color: var(--color-text);
}

.rev__reason {
  color: var(--color-text);
}

.rev__action {
  width: 1%;
  white-space: nowrap;
  text-align: right;
}

.rev__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
