<script setup lang="ts">
/**
 * Onglet « Données » d'une requête (4.7-a, 4.7-a bis) : un tableau, une colonne par variable, une
 * ligne par cas ; ou un fichier CSV ou un classeur (première feuille) du projet, en lecture seule,
 * relu à chaque envoi. Le tableau
 * s'enregistre seul (`data_save`) ; coller des cellules d'un tableur ajoute des lignes (JD2).
 *
 * Étude des parcours (T11, X3, X4) : « Tableau | Fichier » est un choix ; « + Cas » met le
 * curseur dans la ligne ajoutée ; Tab et Entrée vont de cellule en cellule comme dans un tableur
 * (Entrée sur la dernière ligne remplie en ajoute une) ; l'aide est derrière « ? ». Le cas choisi
 * s'affiche à la place de la réponse (`CaseView`, monté par l'onglet de la requête), ici seulement
 * quand la réponse a sa fenêtre. Jamais proposé sur l'étape d'un test.
 *
 * Un fichier déposé sur l'onglet devient le jeu de données, comme par « Fichier » ; « Annuler » remet
 * celui d'avant (docs/plan-glisser-partout.md, GP7 ; 4.7-a ter).
 */
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import DropFrame from "@/components/ui/DropFrame.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import SaveState from "@/components/ui/SaveState.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import CaseView from "@/components/workbench/CaseView.vue";
import { useAutosave } from "@/composables/useAutosave";
import { useDragMark } from "@/composables/useDragMark";
import { useGuard } from "@/composables/useGuard";
import { droppedItems, mayServe, takeFiles } from "@/lib/droppedFiles";
import { countLabel } from "@/lib/format";
import { variableNames } from "@/lib/variables";
import { useDatasetsStore } from "@/stores/datasets";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { DataReceived, DataTable } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const datasets = useDatasetsStore();
const windows = useWindowsStore();
const toasts = useToastStore();
const guard = useGuard();
const root = useTemplateRef<HTMLElement>("root");
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const set = computed(() => datasets.sets[props.editorKey] ?? null);
const editable = computed(() => set.value?.link.editable ?? true);
/** Tableau en cours d'édition ; `null` sans jeu de données. */
const table = ref<DataTable | null>(null);

/** Tableau vide : la référence quand la requête n'a pas encore de jeu de données. */
const EMPTY: DataTable = { columns: [], rows: [] };

const autosave = useAutosave(
  () => (editable.value ? (table.value ?? EMPTY) : null),
  async () => {
    const current = editor.value;
    if (!current || !table.value || table.value.columns.length === 0) return;
    const saved = await datasets.save(
      props.editorKey,
      current.projectId,
      current.path,
      table.value,
    );
    // Le cœur a lié le tableau à la requête (étiquette `data:`) : le brouillon le garde.
    if (current.draft) current.draft.data = saved.link;
  },
);

async function load(): Promise<void> {
  const current = editor.value;
  if (!current) return;
  const loaded = await datasets.load(props.editorKey, current.projectId, current.path);
  table.value = loaded
    ? { columns: [...loaded.columns], rows: loaded.rows.map((r) => [...r]) }
    : null;
  autosave.reset();
}

watch(
  () => [editor.value?.path, editor.value?.draft?.data?.file] as const,
  () => void load().catch(() => undefined),
  { immediate: true },
);

const caseCount = computed(
  () => table.value?.rows.filter((row) => row.some((cell) => cell.trim() !== "")).length ?? 0,
);
const current = computed(() =>
  Math.min(Math.max(datasets.selected[props.editorKey] ?? 1, 1), Math.max(caseCount.value, 1)),
);
const outcome = computed(() => datasets.outcomes[props.editorKey] ?? null);
const casesPassed = computed(
  () => outcome.value?.cases.filter((c) => c.outcome?.passed === true).length ?? 0,
);

function caseStatus(number: number): "ok" | "ko" | null {
  const found = outcome.value?.cases.find((c) => c.number === number);
  if (!found) return null;
  return found.outcome?.passed === true ? "ok" : "ko";
}

async function refreshPreview(): Promise<void> {
  const current = editor.value;
  const environment = current ? workbench.activeEnvironment(current.projectId) : null;
  if (!current?.draft || environment === null || caseCount.value === 0) return;
  await datasets.preview(
    props.editorKey,
    current.projectId,
    current.path,
    current.draft,
    environment,
  );
}

watch(
  () => [current.value, set.value?.link.file, autosave.state.value] as const,
  ([, , state]) => {
    if (state === "saved") void refreshPreview().catch(() => undefined);
  },
  { immediate: true },
);

function selectCase(number: number): void {
  datasets.select(props.editorKey, number);
  const shown = outcome.value?.cases.find((c) => c.number === number);
  const current = editor.value;
  if (current && shown?.outcome) current.outcome = shown.outcome;
}

/** Commence un tableau : les variables de l'adresse deviennent les colonnes. */
function start(): void {
  const url = editor.value?.draft?.url ?? "";
  const names = variableNames(url).filter((name) => name !== "baseUrl");
  const columns = names.length > 0 ? names : ["valeur"];
  table.value = { columns, rows: [columns.map(() => "")] };
}

function addColumn(): void {
  if (!table.value) return;
  table.value.columns.push(`colonne${String(table.value.columns.length + 1)}`);
  for (const row of table.value.rows) row.push("");
}

function removeColumn(index: number): void {
  if (!table.value || table.value.columns.length <= 1) return;
  table.value.columns.splice(index, 1);
  for (const row of table.value.rows) row.splice(index, 1);
}

/** Met le curseur dans la cellule (`row`, `column`) du tableau. */
async function focusCell(row: number, column: number): Promise<void> {
  await nextTick();
  root.value
    ?.querySelector<HTMLInputElement>(`[data-cell="${String(row)}:${String(column)}"]`)
    ?.focus();
}

/** « + Cas » (X4) : une ligne de plus, le curseur dans sa cellule `column` (la première). */
async function addRow(column = 0): Promise<void> {
  if (!table.value) return;
  table.value.rows.push(table.value.columns.map(() => ""));
  await focusCell(table.value.rows.length - 1, column);
}

/**
 * Tab et Entrée comme dans un tableur (T11) : Entrée descend d'une ligne (Maj+Entrée remonte),
 * et sur la dernière ligne remplie en ajoute une ; Tab sur la dernière cellule en ajoute une.
 */
async function onCellKeydown(event: KeyboardEvent, row: number, column: number): Promise<void> {
  const current = table.value;
  if (!current || event.ctrlKey || event.metaKey || event.altKey) return;
  const last = current.rows.length - 1;
  const filled = (current.rows[row] ?? []).some((cell) => cell.trim() !== "");
  if (event.key === "Enter") {
    event.preventDefault();
    const target = event.shiftKey ? row - 1 : row + 1;
    if (target < 0) return;
    if (target > last) {
      if (filled) await addRow(column);
      return;
    }
    await focusCell(target, column);
  } else if (
    event.key === "Tab" &&
    !event.shiftKey &&
    row === last &&
    column === current.columns.length - 1 &&
    filled
  ) {
    event.preventDefault();
    await addRow();
  }
}

function removeRow(index: number): void {
  table.value?.rows.splice(index, 1);
}

/** Coller des cellules d'un tableur (tabulations) ajoute des lignes (JD2). */
async function onPaste(event: ClipboardEvent): Promise<void> {
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (!table.value || !text.includes("\t")) return;
  event.preventDefault();
  const rows = await datasets.parse(text);
  const width = table.value.columns.length;
  for (const row of rows) {
    const cells = row.slice(0, width);
    while (cells.length < width) cells.push("");
    table.value.rows.push(cells);
  }
}

/** Un fichier est au-dessus de l'onglet. */
const { mark: dropping, over, leave, take } = useDragMark<true>();

function onDragOver(event: DragEvent): void {
  over(mayServe(event) && takeFiles(event) ? true : null);
}

function onDrop(event: DragEvent): void {
  if (!take()) return;
  const { files, folders } = droppedItems(event.dataTransfer);
  const [file] = files;
  guard(() => {
    if (!file || files.length + folders.length > 1)
      throw new Error("Déposez un seul fichier, CSV ou classeur.");
    return adopt((key, projectId, path) => datasets.dropFile(key, projectId, path, file));
  });
}

/** Un fichier, choisi ou déposé, devient le jeu de données ; « Annuler » remet celui d'avant. */
async function adopt(
  receive: (key: string, projectId: string, path: string) => Promise<DataReceived | null>,
): Promise<void> {
  const key = props.editorKey;
  const current = editor.value;
  // Le tableau saisi est d'abord écrit : c'est lui qu'« Annuler » remettra.
  if (!current || !(await autosave.flush())) return;
  const { projectId, path } = current;
  const received = await receive(key, projectId, path);
  if (!received) return;
  const { link } = received.set;
  if (current.draft) current.draft.data = link;
  await load();
  const name = link.file.split("/").at(-1) ?? link.file;
  toasts.show(`« ${name} » est le jeu de données de la requête.`, {
    action: {
      label: "Annuler",
      run: async () => {
        // Ce qui a changé depuis dans la requête reste.
        await workbench.save(key);
        await datasets.takeBack(key, projectId, path, received);
        await workbench.reloadOpened(projectId, [path]);
        await load();
      },
    },
  });
}

async function removeSet(): Promise<void> {
  const current = editor.value;
  if (!current) return;
  await datasets.remove(props.editorKey, current.projectId, current.path);
  if (current.draft) delete current.draft.data;
  table.value = null;
  autosave.reset();
}

/** Nature du fichier lié, d'après son extension : CSV, XLSX, ODS… */
const fileKind = computed(() => {
  const file = set.value?.link.file ?? "";
  const ext = /\.([a-z]+)$/i.exec(file)?.[1]?.toUpperCase();
  return ext && ext !== "TSV" && ext !== "TXT" ? ext : "CSV";
});

/** Source choisie : un tableau d'Arnod, ou un fichier CSV relu à chaque envoi (4.7-a bis). */
type Source = "table" | "file";
const SOURCES: readonly { id: Source | ""; label: string }[] = [
  { id: "table", label: "Tableau" },
  { id: "file", label: "Fichier" },
];
const source = computed<Source | "">(() =>
  table.value === null ? "" : editable.value ? "table" : "file",
);

/**
 * « Tableau » : commence un tableau, ou fait d'un fichier CSV lié un tableau d'Arnod (le fichier
 * reste dans le projet, la requête lit désormais le tableau).
 */
async function useTable(): Promise<void> {
  if (table.value === null) {
    start();
    await focusCell(0, 0);
    return;
  }
  const current = editor.value;
  if (editable.value || !current) return;
  const copy: DataTable = {
    columns: [...table.value.columns],
    rows: table.value.rows.map((row) => [...row]),
  };
  await datasets.remove(props.editorKey, current.projectId, current.path);
  const saved = await datasets.save(props.editorKey, current.projectId, current.path, copy);
  if (current.draft) current.draft.data = saved.link;
  await load();
}

/** « Fichier » (CSV ou classeur) : choisi dans le sélecteur du système, il remplace le tableau. */
async function useFile(): Promise<void> {
  if (source.value !== "file") await adopt(datasets.importFile);
}

async function openFile(): Promise<void> {
  const current = editor.value;
  if (current) await datasets.open(current.projectId, current.path);
}
</script>

<template>
  <div
    ref="root"
    class="data"
    @paste="guard(() => onPaste($event))"
    @dragover="onDragOver"
    @dragleave="leave"
    @drop="onDrop"
  >
    <DropFrame
      v-if="dropping"
      class="data__frame"
      text="Déposez pour en faire le jeu de données"
      detail="Copié dans le projet, joué cas par cas"
    />
    <div class="data__bar">
      <span class="field-label" aria-hidden="true">Source</span>
      <SegmentedControl
        label="Source des données"
        :options="SOURCES"
        :model-value="source"
        buttons
        @update:model-value="guard($event === 'file' ? useFile : useTable)"
      />
      <HelpButton label="Aide sur les jeux de données">
        <p>
          La requête est jouée une fois par cas, et échoue dès qu'un cas échoue. Chaque colonne est
          une variable, à écrire <code v-text="'{{nom}}'" /> dans l'adresse, le corps ou une
          assertion.
        </p>
        <p>
          Coller des cellules depuis un tableur ajoute des lignes. Un fichier CSV ou un classeur
          Excel (sa première feuille), choisi ou déposé ici, est rangé tel quel dans le projet,
          partagé avec l'équipe et relu à chaque envoi.
        </p>
      </HelpButton>
      <span class="data__spacer" />
      <template v-if="table">
        <SaveState
          v-if="editable"
          :state="autosave.state.value"
          :error="autosave.error.value"
          @retry="autosave.flush()"
        />
        <BaseButton v-if="editable" variant="link" @click="addRow()">+ Cas</BaseButton>
      </template>
    </div>
    <template v-if="table">
      <p v-if="!editable && set" class="data__file">
        <span class="data__badge">{{ fileKind }}</span> <b>{{ set.link.file }}</b> ·
        {{ countLabel(caseCount, "ligne", "lignes") }}
        <BaseButton variant="link" @click="guard(openFile)">Ouvrir</BaseButton>
      </p>
      <p v-if="set?.error" class="data__error" role="alert">{{ set.error }}</p>
      <table class="data__table" aria-label="Jeu de données">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th v-for="(column, c) in table.columns" :key="c" scope="col">
              <span class="data__head">
                <input
                  v-if="editable"
                  v-model="table.columns[c]"
                  class="data__input data__input--head field--quiet"
                  :aria-label="`Nom de la colonne ${c + 1}`"
                />
                <span v-else>{{ column }}</span>
                <RowRemoveButton
                  v-if="editable && table.columns.length > 1"
                  :label="`Retirer la colonne ${column}`"
                  @click="removeColumn(c)"
                />
              </span>
            </th>
            <th v-if="editable" scope="col">
              <button
                type="button"
                class="data__column"
                aria-label="Ajouter une colonne"
                title="Ajouter une colonne"
                @click="addColumn"
              >
                +
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, r) in table.rows"
            :key="r"
            :class="{ 'data__row--current': current === r + 1 }"
          >
            <th scope="row">
              <button
                type="button"
                class="data__case"
                :aria-label="`Choisir le cas ${r + 1}`"
                :aria-pressed="current === r + 1"
                @click="selectCase(r + 1)"
              >
                <span v-if="caseStatus(r + 1)" :class="`data__mark--${caseStatus(r + 1)}`">{{
                  caseStatus(r + 1) === "ok" ? "✓" : "✕"
                }}</span>
                {{ r + 1 }}
              </button>
            </th>
            <td v-for="(_, c) in table.columns" :key="c">
              <input
                v-if="editable"
                v-model="row[c]"
                class="data__input field--quiet"
                :data-cell="`${r}:${c}`"
                :aria-label="`Cas ${r + 1}, ${table.columns[c]}`"
                @keydown="onCellKeydown($event, r, c)"
              />
              <span v-else>{{ row[c] }}</span>
            </td>
            <td v-if="editable">
              <RowRemoveButton :label="`Retirer le cas ${r + 1}`" @click="removeRow(r)" />
            </td>
          </tr>
        </tbody>
      </table>
      <p class="data__foot">
        <BaseButton variant="link" @click="guard(removeSet)">Retirer le jeu de données</BaseButton>
      </p>
      <!-- La réponse a sa fenêtre : le cas choisi reste visible ici (4.7-a). -->
      <CaseView v-if="windows.resultDetached" class="data__case-view" :editor-key="editorKey" />
      <p v-if="outcome" class="data__muted">
        {{ countLabel(casesPassed, "cas réussi", "cas réussis") }} sur {{ outcome.cases.length }}.
      </p>
    </template>
    <p v-else class="data__empty">
      Une colonne par variable, une ligne par cas : la requête est jouée une fois par cas.
    </p>
  </div>
</template>

<style scoped>
/* Tout l'onglet reçoit un fichier, pas seulement le tableau. */
.data {
  position: relative;
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: 0.75rem;
}

.data__frame {
  margin: -0.5rem;
}

.data__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.data__spacer {
  flex: 1;
}

.data__file {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
}

.data__badge {
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

.data__error {
  margin: 0;
  color: var(--color-danger);
}

.data__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-small);
}

.data__table th,
.data__table td {
  padding: 0.125rem 0.25rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
}

.data__head {
  position: relative;
  display: flex;
  align-items: center;
}

/* × d'une colonne ou d'un cas : au survol de sa colonne ou de sa ligne, ou au focus. Celui d'une
   colonne se pose sur la fin de son nom, qui garde sinon toute la largeur. */
.data__table :is(thead th, tbody tr):not(:hover, :focus-within) :deep(.row-remove) {
  color: transparent;
}

.data__head :deep(.row-remove) {
  position: absolute;
  right: 0;
}

.data__table th:is(:hover, :focus-within) .data__input--head {
  padding-right: 1.5rem;
}

.data__row--current {
  background: var(--color-accent-soft);
}

.data__input {
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 0.375rem;
  font: var(--text-small) var(--font-mono);
}

.data__input--head {
  font-weight: 600;
}

.data__case {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 2rem;
  min-height: var(--control-xs);
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.data__column {
  display: inline-grid;
  place-items: center;
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.data__foot {
  display: flex;
  justify-content: flex-end;
  margin: 0;
}

.data__case:focus-visible,
.data__column:focus-visible,
.data__input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.data__mark--ok {
  color: var(--color-success);
}

.data__mark--ko {
  color: var(--color-danger);
}

.data__case-view {
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.data__muted,
.data__empty {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
