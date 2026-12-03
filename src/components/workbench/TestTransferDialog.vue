<script setup lang="ts">
/**
 * « Transférer au référentiel de tests » (2.2-b, 3.2-c ; étude des parcours D6, S7, X5, X6) : un
 * essai de « Non classés » (« Ranger ▾ › Comme test du référentiel… ») ou la requête d'un endpoint
 * (menu ⋯) devient l'étape 1 d'un nouveau test, ou une étape de plus d'un test existant qui appelle
 * déjà son opération. Le cœur propose le nom (tiré de l'opération) et le dossier (celui des autres
 * tests de l'opération) ; un essai peut rejoindre un autre projet. Une étape n'est jamais liée à un
 * contrat : la requête quitte l'endpoint. La notification propose « Ouvrir le test » et « Annuler ».
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import ChoiceList, { type ChoiceItem } from "@/components/ui/ChoiceList.vue";
import { countLabel } from "@/lib/format";
import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useToastStore } from "@/stores/toasts";
import { useTransferStore } from "@/stores/transfer";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TestTarget, TransferTarget, TransferTargets } from "@/types/ipc";

const props = defineProps<{ open: boolean; editorKey: string }>();
const emit = defineEmits<{ close: [] }>();

const workbench = useWorkbenchStore();
const catalog = useCatalogStore();
const navigation = useNavigationStore();
const transfer = useTransferStore();
const toasts = useToastStore();
const ids = { name: useId(), place: useId(), error: useId() };

const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const request = computed(() => editor.value?.draft ?? null);
const inbox = computed(() => catalog.isInbox(editor.value?.projectId ?? ""));

/** Destinations de chaque projet proposé, dans l'ordre affiché. */
const loaded = ref<{ projectId: string; targets: TransferTargets }[]>([]);
const name = ref("");
const selected = ref<string | null>(null);
const error = ref<string | null>(null);
const busy = ref(false);
const ready = ref(false);

/**
 * Projets où ranger : celui de la requête ; pour un essai de « Non classés », aussi ceux du
 * workspace courant (tous sur « Tous les projets »), dossier introuvable exclu (D6).
 */
function projectsToList(own: string): string[] {
  if (!catalog.isInbox(own)) return [own];
  const workspace = navigation.currentWorkspaceId;
  const others = (workspace === null ? catalog.projects : catalog.projectsOf(workspace)).filter(
    (p) => p.id !== own && p.status !== "missing" && !catalog.isInbox(p.id),
  );
  return [own, ...others.map((p) => p.id)];
}

const SEP = "|";

function lastSegment(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** « commandes / v2 / » : le chemin du parent, estompé devant le nom. */
function prefixOf(path: string): string | undefined {
  const i = path.lastIndexOf("/");
  return i < 0 ? undefined : `${path.slice(0, i).replaceAll("/", " / ")} / `;
}

const several = computed(() => loaded.value.length > 1);
const projectName = (id: string): string => catalog.projectById(id)?.name ?? "";

/** Tests existants qui appellent l'opération, par projet. */
const using = computed(() =>
  loaded.value.flatMap(({ projectId, targets }) =>
    targets.tests.filter((t) => t.uses).map((test) => ({ projectId, test })),
  ),
);

const items = computed<ChoiceItem[]>(() => {
  const out: ChoiceItem[] = [];
  for (const { projectId, targets } of loaded.value) {
    const group = several.value ? projectName(projectId) : "Un nouveau test dans";
    const proposed = targets.proposed;
    const folders = [...targets.folders].sort(
      (a, b) =>
        Number(b.path === proposed) - Number(a.path === proposed) ||
        Number(b.path === "") - Number(a.path === ""),
    );
    for (const folder of folders) {
      const root = folder.path === "";
      out.push({
        id: ["new", projectId, folder.path].join(SEP),
        label: root ? "Référentiel de tests" : lastSegment(folder.path),
        prefix: root ? undefined : prefixOf(folder.path),
        note: folder.path === proposed ? "proposé" : root && !several.value ? "racine" : undefined,
        accent: folder.path === proposed,
        group,
      });
    }
  }
  for (const { projectId, test } of using.value) {
    const n = test.steps.length;
    out.push({
      id: ["step", projectId, test.path].join(SEP),
      label: test.name,
      prefix: `${several.value ? `${projectName(projectId)} › ` : ""}${prefixOf(test.path) ?? ""}`,
      note: `${countLabel(n, "étape", "étapes")} · devient l'étape ${String(n + 1)}`,
      group: "Comme étape d'un test existant",
    });
  }
  return out;
});

/** Choix courant : projet, et nouveau test dans un dossier ou étape d'un test existant. */
const choice = computed<{ projectId: string; folder?: string; test?: TestTarget } | null>(() => {
  const [kind, projectId, path] = (selected.value ?? "").split(SEP);
  if (projectId === undefined || path === undefined) return null;
  if (kind === "new") return { projectId, folder: path };
  const test = using.value.find((u) => u.projectId === projectId && u.test.path === path)?.test;
  return test ? { projectId, test } : null;
});

const description = computed(() => {
  const current = request.value?.name ?? "";
  if (inbox.value) return `« ${current} » devient l'étape 1 d'un nouveau test.`;
  return using.value.length > 0
    ? `La requête « ${current} » devient une étape d'un nouveau test ou d'un test existant.`
    : `La requête « ${current} » devient l'étape 1 d'un nouveau test.`;
});

const checked = computed(() => request.value?.assertions.filter((a) => a.enabled).length ?? 0);
/** Ce qui part avec la requête, accordé : « et son assertion », « et ses 3 assertions ». */
const taken = computed(() => {
  const place = choice.value?.test
    ? `l'étape ${String(choice.value.test.steps.length + 1)} de « ${choice.value.test.name} »`
    : "la première étape du test";
  if (checked.value === 0) return `la requête, sans assertion, devient ${place}.`;
  if (checked.value === 1) return `la requête et son assertion deviennent ${place}.`;
  return `la requête et ses ${countLabel(checked.value, "assertion", "assertions")} deviennent ${place}.`;
});
const operation = computed(() => request.value?.contract?.operation ?? "");

watch(
  () => props.open,
  async (open) => {
    ready.value = false;
    const current = editor.value;
    const draft = request.value;
    if (!open || !current || !draft) return;
    const source = { projectId: current.projectId, path: current.path, name: draft.name };
    error.value = null;
    try {
      // Le projet de la requête d'abord ; un autre projet illisible est seulement omis.
      const projects = projectsToList(current.projectId);
      const found = await Promise.all(
        projects.map((projectId, i) =>
          transfer.targets(source, projectId).catch((cause: unknown) => {
            if (i === 0) throw cause;
            return null;
          }),
        ),
      );
      loaded.value = projects.flatMap((projectId, i) => {
        const targets = found[i];
        return targets ? [{ projectId, targets }] : [];
      });
      const first = loaded.value[0];
      name.value = first?.targets.testName ?? draft.name;
      const proposal = loaded.value.find((l) => l.targets.proposed !== null);
      selected.value = proposal
        ? ["new", proposal.projectId, proposal.targets.proposed ?? ""].join(SEP)
        : ["new", current.projectId, ""].join(SEP);
      ready.value = true;
    } catch (caught) {
      emit("close");
      toasts.showError(caught);
    }
  },
  { immediate: true },
);

async function submit(): Promise<void> {
  const current = editor.value;
  const draft = request.value;
  const chosen = choice.value;
  if (busy.value || !current || !draft || !chosen) return;
  const testName = name.value.trim();
  let destination: TransferTarget;
  if (chosen.test) {
    destination = { kind: "step", test: chosen.test.path, position: chosen.test.steps.length };
  } else if (testName === "") {
    return;
  } else {
    destination = { kind: "newTest", folder: chosen.folder ?? "", name: testName };
  }
  busy.value = true;
  error.value = null;
  try {
    await transfer.toTest(
      { projectId: current.projectId, path: current.path, name: draft.name },
      chosen.projectId,
      destination,
    );
    emit("close");
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="open && ready"
    title="Transférer au référentiel de tests"
    :description="description"
    @close="emit('close')"
  >
    <form class="transfer" novalidate @submit.prevent="submit">
      <label :for="ids.name" class="transfer__label">Nom du test</label>
      <input
        :id="ids.name"
        v-model="name"
        class="transfer__input"
        type="text"
        autocomplete="off"
        :disabled="choice?.test !== undefined"
        :aria-invalid="error !== null"
        :aria-describedby="error ? ids.error : undefined"
      />
      <span :id="ids.place" class="transfer__label">Ranger dans</span>
      <ChoiceList v-model="selected" :items="items" label="Ranger dans" />
      <div class="transfer__summary">
        <p>Repris tels quels : {{ taken }}</p>
        <p v-if="operation">
          Une étape n'est pas liée à un contrat : elle quitte l'endpoint
          <code>{{ operation }}</code> et ne sera plus vérifiée contre lui.
        </p>
      </div>
      <p v-if="error" :id="ids.error" class="transfer__error" role="alert">{{ error }}</p>
      <div class="transfer__actions">
        <BaseButton @click="emit('close')">Annuler</BaseButton>
        <BaseButton
          variant="primary"
          type="submit"
          :disabled="busy || choice === null || (!choice.test && name.trim() === '')"
        >
          Transférer
        </BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
/* Toute la largeur de la fenêtre (36rem) : rien ne déborde, ni la note ni « Transférer ». */
.transfer {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

/* Libellé d'un champ : texte secondaire, petite taille (composant Field, 2.2-b, 3.2-c). */
.transfer__label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.transfer__input {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

.transfer__input:disabled {
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.transfer__input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.transfer__summary {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  background: var(--color-chip);
}

.transfer__summary p {
  margin: 0;
  line-height: 1.5;
}

.transfer__summary code {
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.transfer__error {
  margin: 0;
  color: var(--color-danger);
}

.transfer__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
