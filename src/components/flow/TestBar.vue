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
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import CoversField from "@/components/recette/CoversField.vue";
import ReviewBanner from "@/components/review/ReviewBanner.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import type { MenuItem } from "@/components/ui/menu";
import SaveState from "@/components/ui/SaveState.vue";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";
import type { AutosaveState } from "@/composables/useAutosave";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { useSidebarVisible } from "@/composables/useSidebarVisible";
import { formatAgo } from "@/lib/format";
import { findFolder, parentPath } from "@/lib/tree";
import { useFlowsStore } from "@/stores/flows";
import { useQualityStore } from "@/stores/quality";
import { useRunsStore } from "@/stores/runs";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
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
const windows = useWindowsStore();
const { shows } = useSidebarVisible();
const guard = useGuard();

/** Zone étroite : « il y a 5 min » s'efface d'abord, puis le dossier parent, dit en infobulle. */
const bar = useTemplateRef<HTMLElement>("bar");
const reduced = useNarrow(() => bar.value, 46);
const narrow = useNarrow(() => bar.value, 34);

const view = computed(() => workbench.tests[flows.key(props.projectId, props.path)] ?? null);
const flow = computed(() => flows.draft(props.projectId, props.path));
const node = computed(() => findFolder(workbench.trees[props.projectId]?.tests ?? [], props.path));
const name = computed(() => view.value?.name ?? props.path.split("/").at(-1) ?? props.path);
const parent = computed(() => {
  const above = parentPath(props.path);
  return above === "" ? "Référentiel de tests" : (above.split("/").at(-1) ?? above);
});
const showEnvironment = computed(() => windows.kind === "main" && !shows(props.projectId));

const title = useTemplateRef<InstanceType<typeof EditableTitle>>("title");
const tagsEditor = useTemplateRef<InstanceType<typeof TagsEditor>>("tagsEditor");

/** Titre validé (Entrée ou sortie du champ) : la même commande que « Renommer ». */
async function rename(next: string): Promise<void> {
  try {
    await props.flush();
    await workbench.rename(props.projectId, props.path, next);
  } catch (caught) {
    title.value?.reset();
    toasts.showError(caught);
  }
}

/** Étiquettes du test (T9) : celles de son dossier, écrites dans `folder.yml`. */
const tags = ref<string[]>([]);
watch(
  () => node.value?.tags,
  (saved) => {
    tags.value = [...(saved ?? [])];
  },
  { immediate: true },
);
watch(
  tags,
  (next) => {
    const saved = node.value?.tags ?? [];
    if (next.join("\u0000") === saved.join("\u0000")) return;
    guard(() => workbench.setFolderTags(props.projectId, props.path, [...next]));
  },
  { deep: true },
);

// --- Dernière exécution (R4 du plan V4) ----------------------------------------------------

const run = computed(() => workbench.runs[props.projectId] ?? null);
/** Verdict du test dans le run montré, s'il l'a joué. */
const verdict = computed(() => run.value?.tests.find((t) => t.path === props.path) ?? null);
const running = computed(() => run.value !== null && !run.value.finished && verdict.value !== null);

/**
 * « ✓ Réussi », « il y a 5 min », ou « ◐ En cours · 3/5 » : le run du projet s'il a joué ce test
 * (`link` : un clic l'ouvre), sinon la dernière exécution de ses requêtes.
 */
const last = computed(() => {
  const current = run.value;
  const test = verdict.value;
  if (current && test) {
    if (!current.finished) {
      const done = current.items.filter(
        (i) => i.test === props.path && !["pending", "running"].includes(i.status),
      ).length;
      const text = `◐ En cours · ${String(done)}/${String(test.steps)}`;
      return { text, ago: "", tone: "running", link: true };
    }
    const ago = current.finishedAt === null ? "" : formatAgo(current.finishedAt);
    if (current.cancelled) return { text: "Annulé", ago, tone: "muted", link: true };
    const end = current.ends.find((e) => e.test === props.path);
    if (end ? end.passed : test.status === "passed")
      return { text: "✓ Réussi", ago, tone: "ok", link: true };
    const where = test.failedStep === null ? "" : ` à l'étape ${String(test.failedStep)}`;
    return { text: `✕ En échec${where}`, ago, tone: "ko", link: true };
  }
  const statuses = workbench.statuses[props.projectId] ?? {};
  const known = (view.value?.steps ?? []).flatMap((s) => statuses[s.path] ?? []);
  if (known.length === 0) return null;
  const ago = formatAgo(Math.max(...known.map((s) => s.at)));
  return known.every((s) => s.passed)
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
  ];
});
const menuLabel = computed(() => `Actions du ${props.isTest ? "test" : "dossier"} ${name.value}`);

function onMenu(id: string): void {
  const { projectId, path } = props;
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
  <header class="test__head">
    <div ref="bar" class="test__bar">
      <span v-if="!narrow" class="test__crumb" :title="parentPath(path) || undefined"
        ><span class="test__folder">{{ parent }}</span
        ><span aria-hidden="true"> ›</span></span
      >
      <h2 :id="titleId" class="test__title">
        <EditableTitle
          ref="title"
          :name="name"
          :label="isTest ? 'Nom du test' : 'Nom du dossier'"
          @commit="rename"
        />
      </h2>
      <component
        :is="last.link ? 'button' : 'span'"
        v-if="last"
        class="test__last"
        :class="`test__last--${last.tone}`"
        v-bind="last.link ? { type: 'button', title: 'Voir le run' } : {}"
        @click="openRun"
        >{{ last.text
        }}<span v-if="last.ago && !reduced" class="test__ago">{{ ` ${last.ago}` }}</span
        ><span v-if="last.link" class="visually-hidden">, voir le run</span></component
      >
      <TagsEditor
        ref="tagsEditor"
        v-model="tags"
        class="test__tags"
        compact
        quiet
        :project-id="projectId"
        :label="isTest ? 'Étiquettes du test' : 'Étiquettes du dossier'"
      />
      <span class="test__spacer" />
      <SaveState
        v-if="saveState === 'error'"
        :state="saveState"
        :error="saveError"
        @retry="flush()"
      />
      <EnvironmentChip v-if="showEnvironment" :project-id="projectId" variant="title" />
      <BaseMenu :items="menu" :label="menuLabel" align="end" @select="onMenu">
        <template #trigger="{ attrs }">
          <button
            v-bind="attrs"
            type="button"
            class="test__more"
            :aria-label="menuLabel"
            :title="menuLabel"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
      <BaseButton
        v-if="running"
        class="test__run"
        @click="guard(() => workbench.cancelRun(projectId))"
        >Arrêter</BaseButton
      >
      <BaseButton
        v-else
        variant="primary"
        class="test__run"
        :disabled="isTest && flow?.steps.length === 0"
        @click="guard(start)"
      >
        <span
          >▶ Exécuter<span class="visually-hidden">{{
            isTest ? " le test" : " le dossier"
          }}</span></span
        >
      </BaseButton>
    </div>
    <template v-if="view?.test">
      <!-- V8 lot C (6.6-b) : un test à revoir. -->
      <ReviewBanner class="test__review" :project-id="projectId" :path="path" />
      <CoversField class="test__covers" :project-id="projectId" :test="path" />
    </template>
  </header>
</template>

<style scoped>
.test__head {
  flex: none;
}

/* Une seule rangée : les étiquettes se coupent les premières, puis le nom. */
.test__bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 3.25rem;
  padding: 0 1.25rem;
  border-bottom: 1px solid var(--color-border);
}

.test__crumb {
  display: flex;
  flex: 0 1 auto;
  min-width: 2.5rem;
  max-width: 12rem;
  font-size: var(--text-small);
  white-space: pre;
  color: var(--color-muted);
}

.test__folder {
  overflow: hidden;
  text-overflow: ellipsis;
}

.test__title {
  display: flex;
  flex: 0 1 auto;
  min-width: 4rem;
  margin: 0 0 0 -0.25rem;
}

.test__last {
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-small);
  font-weight: 600;
  white-space: pre;
  color: var(--color-muted);
}

button.test__last {
  min-height: 1.5rem;
  cursor: pointer;
}

button.test__last:hover {
  text-decoration: underline;
}

.test__last--ok {
  color: var(--color-success);
}

.test__last--ko {
  color: var(--color-danger);
}

.test__last--running {
  color: var(--color-link);
}

.test__tags {
  flex: 0 1000 auto;
  min-width: 1.75rem;
  padding: 0.1875rem;
  overflow-x: auto;
  scrollbar-width: thin;
}

.test__spacer {
  flex: 1 1 0;
}

.test__more {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body-large);
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.test__more:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.test__run {
  flex: none;
  white-space: nowrap;
}

.test__last:focus-visible,
.test__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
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
