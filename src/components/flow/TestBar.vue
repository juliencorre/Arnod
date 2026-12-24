<script setup lang="ts">
/**
 * Barre de la page d'un test (docs/plan-test-une-page.md, PT1, PT14 ; 4.2-a) : le dossier parent, le
 * nom modifiable sur place, la dernière exécution en un lien vers le run, les étiquettes en
 * pastilles ; à droite « ⋯ », puis le seul bouton plein, « ▶ Exécuter ». Pendant l'exécution : où
 * elle en est, et « Arrêter ».
 *
 * Le reste ne se montre que s'il sert (R9) : l'environnement quand la barre latérale ne le montre
 * pas, « Non enregistré · Réessayer », et sous la barre « à revoir » et « Couvre ».
 */
import { computed, nextTick, useTemplateRef } from "vue";

import CoversField from "@/components/recette/CoversField.vue";
import ReviewBanner from "@/components/review/ReviewBanner.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import SaveState from "@/components/ui/SaveState.vue";
import BarEnvironment from "@/components/workbench/BarEnvironment.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";
import { useAddToCampaign } from "@/composables/useAddToCampaign";
import type { AutosaveState } from "@/composables/useAutosave";
import { useFolderTags } from "@/composables/useFolderTags";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { formatAgo } from "@/lib/format";
import { runCounts, runningText } from "@/lib/status";
import { useFlowsStore } from "@/stores/flows";
import { useQualityStore } from "@/stores/quality";
import { useRunsStore } from "@/stores/runs";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { OnFailure } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  path: string;
  /** Identifiant du titre, pour `aria-labelledby` de la page. */
  titleId: string;
  /** Faux pour un dossier qui range des dossiers : ce n'est pas un test. */
  isTest: boolean;
  /** Enregistrement du schéma. */
  saveState: AutosaveState;
  saveError: string | null;
  /** Enregistre ce qui attend, avant de renommer ou d'exécuter. */
  flush: () => Promise<boolean>;
}>();

const workbench = useWorkbenchStore();
const flows = useFlowsStore();
const quality = useQualityStore();
const runs = useRunsStore();
const toasts = useToastStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();

const view = computed(() => workbench.tests[flows.key(props.projectId, props.path)] ?? null);
const flow = computed(() => flows.draft(props.projectId, props.path));
const name = computed(() => view.value?.name ?? props.path.split("/").at(-1) ?? props.path);
const crumbs = computed(() => pageCrumbs.ofFolder(props.projectId, props.path));

const bar = useTemplateRef<InstanceType<typeof PageBar>>("bar");
const tagsEditor = useTemplateRef<InstanceType<typeof TagsEditor>>("tagsEditor");

/** Titre validé (Entrée ou sortie du champ) : la même commande que « Renommer ». */
async function rename(next: string): Promise<void> {
  try {
    await props.flush();
    await workbench.rename(props.projectId, props.path, next);
  } catch (caught) {
    bar.value?.reset();
    toasts.showError(caught);
  }
}

const tags = useFolderTags(() => props);

// --- Dernière exécution (R4 du plan V4) ----------------------------------------------------

const run = computed(() => workbench.runs[props.projectId] ?? null);
/** Verdict du test dans le run montré, s'il l'a joué. */
const verdict = computed(() => run.value?.tests.find((t) => t.path === props.path) ?? null);
const running = computed(() => run.value !== null && !run.value.finished && verdict.value !== null);

interface LastRun {
  text: string;
  ago: string;
  tone: "ok" | "ko" | "running" | "muted";
  link: boolean;
}

/**
 * « ✓ Réussi », « il y a 5 min », ou « ◐ En cours · 3/5 » : le run du projet s'il a joué ce test
 * (`link` : un clic l'ouvre), sinon le résultat gardé de sa dernière exécution.
 */
const last = computed<LastRun | null>(() => {
  const current = run.value;
  const test = verdict.value;
  if (current && test) {
    if (!current.finished) {
      const { done } = runCounts(current.items.filter((i) => i.test === props.path));
      return { text: runningText(done, test.steps), ago: "", tone: "running", link: true };
    }
    const ago = current.finishedAt === null ? "" : formatAgo(current.finishedAt);
    if (current.cancelled) return { text: "Annulé", ago, tone: "muted", link: true };
    const end = current.ends.find((e) => e.test === props.path);
    if (end ? end.passed : test.status === "passed")
      return { text: "✓ Réussi", ago, tone: "ok", link: true };
    const where = test.failedStep === null ? "" : ` à l'étape ${String(test.failedStep)}`;
    return { text: `✕ En échec${where}`, ago, tone: "ko", link: true };
  }
  const kept = workbench.statuses[props.projectId]?.[props.path];
  if (!kept) return null;
  const ago = formatAgo(kept.at);
  return kept.passed
    ? { text: "✓ Réussi", ago, tone: "ok", link: false }
    : { text: "✕ En échec", ago, tone: "ko", link: false };
});

function openRun(): void {
  if (last.value?.link) guard(() => runs.open(props.projectId));
}

/** « ▶ Exécuter » : le run s'affiche dans la page du test (T10, E9). */
async function start(): Promise<void> {
  await props.flush();
  await workbench.runFolder(props.projectId, props.path, false, true);
}

// --- « ⋯ » (PT14) --------------------------------------------------------------------------

const FAILURE = "failure:";
const FAILURES: { id: OnFailure; label: string; hint: string }[] = [
  { id: "stop", label: "Arrêter le test", hint: "Les étapes suivantes ne sont pas jouées" },
  {
    id: "continue",
    label: "Continuer",
    hint: "Les étapes suivantes sont jouées, le test reste en échec",
  },
];

const grade = computed(() => {
  const note = quality.testOf(props.projectId, props.path);
  return note ? `${note.grade} · ${String(note.score)}/100` : undefined;
});

/** « Ajouter à une campagne ▸ » (docs/plan-glisser-partout.md, GP8), dans un projet qui en a. */
const toCampaign = useAddToCampaign(
  () => props.projectId,
  () => [props.path],
);

const menu = computed<MenuItem[]>(() => {
  const command = { id: "command", label: "Copier la commande", detail: "arnod run" };
  const lastRun = verdict.value ? [{ id: "run", label: "Dernier run" }] : [];
  if (!props.isTest) return [...lastRun, command];
  return [
    {
      id: "mode",
      label:
        flows.mode(props.projectId, props.path) === "diagram" ? "Voir en liste" : "Voir en schéma",
    },
    ...lastRun,
    { id: "properties", label: "Propriétés", separatorBefore: true },
    { id: "quality", label: "Qualité", detail: grade.value },
    { id: "tags", label: "Étiquettes…" },
    {
      id: "failure",
      label: "Si une étape échoue",
      children: FAILURES.map(({ id, label, hint }) => ({
        id: `${FAILURE}${id}`,
        label,
        hint,
        radio: true,
        checked: (flow.value?.onFailure ?? "stop") === id,
      })),
    },
    { ...command, separatorBefore: true },
    ...(toCampaign.entry.value ? [toCampaign.entry.value] : []),
  ];
});
const menuLabel = computed(() => `Actions du ${props.isTest ? "test" : "dossier"} ${name.value}`);

function onMenu(id: string): void {
  const { projectId, path } = props;
  if (toCampaign.select(id)) return;
  if (id.startsWith(FAILURE)) {
    flows.edit(projectId, path, (f) => {
      f.onFailure = id.slice(FAILURE.length) as OnFailure;
    });
  } else if (id === "mode") {
    flows.setMode(projectId, path, flows.mode(projectId, path) === "list" ? "diagram" : "list");
    flows.setPage(projectId, path, "steps");
  } else if (id === "properties" || id === "quality") flows.setPage(projectId, path, id);
  else if (id === "tags") void nextTick(() => tagsEditor.value?.start());
  else if (id === "run") openRun();
  else guard(() => workbench.copyCommand(projectId, path));
}
</script>

<template>
  <div class="test__head">
    <PageBar
      ref="bar"
      class="test__bar"
      :title-id="titleId"
      :title="name"
      :editable="isTest ? 'Nom du test' : 'Nom du dossier'"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="menuLabel"
      @rename="rename"
      @menu="onMenu"
      @menu-opened="toCampaign.opened"
    >
      <template #facts="{ reduced }">
        <BarFact
          v-if="last"
          class="test__last"
          :text="last.text"
          :tone="last.tone"
          :ago="last.ago"
          :short="reduced"
          :action="last.link ? 'Voir le run' : undefined"
          @open="openRun"
        />
        <TagsEditor
          ref="tagsEditor"
          v-model="tags"
          class="test__tags"
          compact
          quiet
          :project-id="projectId"
          :label="isTest ? 'Étiquettes du test' : 'Étiquettes du dossier'"
        />
      </template>
      <template #actions>
        <SaveState :state="saveState" :error="saveError" @retry="flush()" />
        <BarEnvironment :project-id="projectId" />
      </template>
      <template #main>
        <BaseButton v-if="running" @click="guard(() => workbench.cancelRun(projectId))"
          >Arrêter</BaseButton
        >
        <BaseButton
          v-else
          variant="primary"
          :disabled="isTest && flow?.steps.length === 0"
          @click="guard(start)"
        >
          <span
            >▶ Exécuter<span class="visually-hidden">{{
              isTest ? " le test" : " le dossier"
            }}</span></span
          >
        </BaseButton>
      </template>
    </PageBar>
    <template v-if="view?.test">
      <!-- V8 lot C (6.6-b) : un test à revoir. -->
      <ReviewBanner class="test__review" :project-id="projectId" :path="path" />
      <CoversField class="test__covers" :project-id="projectId" :test="path" />
    </template>
  </div>
</template>

<style scoped>
.test__head {
  flex: none;
}

/* Les étiquettes se coupent les premières, avant le nom. */
.test__tags {
  flex: 10 1 8rem;
  max-width: max-content;
  padding: 0.1875rem;
  overflow-x: auto;
  scrollbar-width: thin;
}

/* Sous la barre : une bande par chose utile, sur toute la largeur. */
.test__review,
.test__covers {
  min-height: 2.5rem;
  padding: 0.25rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  border-radius: 0;
}
</style>
