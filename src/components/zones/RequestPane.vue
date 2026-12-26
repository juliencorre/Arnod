<script setup lang="ts">
/**
 * Une requête et sa réponse (docs/plan-requete-allegee.md, RA1, RA12 ; docs/plan-test-une-page.md,
 * PT3, PT15 ; docs/plan-contrat-une-page.md, CO3) : tout l'onglet d'une requête, ou le détail d'une
 * étape dans la page de son test (`step`), d'un endpoint dans celle de son contrat (`inContract`).
 * L'éditeur tient la ligne de titre et l'adresse sur toute la largeur, puis l'envoi et la
 * réponse, côte à côte ou l'un sous l'autre (F6). En automatique, la réponse passe dessous quand il
 * reste moins de 53,75 rem de large (860 px par défaut). Quand la réponse a sa fenêtre, seul l'envoi
 * est montré (docs/plan-resultat-detachable.md, R3).
 *
 * Le « ⋯ » de la réponse, Ctrl+J et le menu Fenêtre la mettent dessous ou à côté (lot F, 1.4-j) ;
 * revenir au côté que donnerait l'automatique rend la place automatique.
 *
 * Section « Données » de l'éditeur ouverte et cas pas encore envoyés (4.7-a) : la réponse montre le
 * cas choisi.
 */
import { computed, onBeforeUnmount, useTemplateRef, watch } from "vue";

import ConflictPanel from "@/components/workbench/ConflictPanel.vue";
import CaseView from "@/components/workbench/CaseView.vue";
import RequestEditor from "@/components/workbench/RequestEditor.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import ResultSide from "@/components/zones/ResultSide.vue";
import { useNarrow } from "@/composables/useNarrow";
import type { StepPlace } from "@/lib/flow";
import { useDatasetsStore } from "@/stores/datasets";
import { useEditorViewStore } from "@/stores/editorView";
import { type ShownPlacement, useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { Placement } from "@/types/ipc";

const props = defineProps<{
  zoneId: string;
  projectId: string;
  path: string;
  placement: Placement;
  /** Étape montrée par l'onglet de son test ; absente dans l'onglet d'une requête. */
  step?: StepPlace;
  /** Endpoint montré par la page de son contrat. */
  inContract?: boolean;
}>();
/** « Fermer l'onglet » (`removed` : fichier supprimé hors d'Arnod, brouillon abandonné). */
const emit = defineEmits<{ close: [removed: boolean] }>();

/** Largeur sous laquelle la réponse passe dessous en automatique. */
const NARROW_REM = 53.75;

const workbench = useWorkbenchStore();
const windows = useWindowsStore();
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, NARROW_REM);
const key = computed(() => requestKey(props.projectId, props.path));
const editor = computed(() => workbench.editors[key.value] ?? null);
const below = computed(() =>
  props.placement === "auto" ? narrow.value : props.placement === "below",
);
const datasets = useDatasetsStore();
const editorView = useEditorViewStore();
/** 4.7-a : section « Données » ouverte, cas pas encore envoyés : la réponse montre le cas choisi. */
const showCase = computed(
  () =>
    editorView.tabOf(key.value) === "data" &&
    Boolean(datasets.sets[key.value]) &&
    !datasets.outcomes[key.value],
);

watch(
  key,
  () => {
    void workbench.openEditor(props.projectId, props.path);
  },
  { immediate: true },
);

/** Place montrée et place automatique, pour Ctrl+J et le menu Fenêtre (1.4-j). */
const shown = computed<ShownPlacement>(() => ({
  shown: below.value ? "below" : "right",
  auto: narrow.value ? "below" : "right",
}));
watch(
  shown,
  (view) => {
    windows.reportPlacement(props.zoneId, view);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  windows.reportPlacement(props.zoneId, null);
});
</script>

<template>
  <div ref="root" class="request-pane">
    <div v-if="editor?.loadError" class="request-pane__missing" role="alert">
      <p>{{ editor.loadError }}</p>
      <!-- Illisible, elle laisse ouverte la page qui la montre (PT16, CO12). -->
      <BaseButton v-if="!step && !inContract" @click="emit('close', false)"
        >Fermer l'onglet</BaseButton
      >
    </div>
    <p v-else-if="!editor?.draft" class="request-pane__loading">Chargement…</p>
    <!-- Lot I : brouillon en conflit avec le disque, ou fichier supprimé hors d'Arnod. -->
    <ConflictPanel
      v-else-if="editor.conflict || editor.removedOnDisk"
      :editor-key="key"
      :page="step ? 'test' : inContract ? 'contract' : undefined"
      @close="emit('close', true)"
    />
    <!-- Une autre requête recrée l'éditeur ; la même, renommée ou déplacée, le garde. -->
    <RequestEditor
      v-else
      :key="editor.serial"
      :editor-key="key"
      :stacked="below"
      :alone="windows.resultDetached"
      :step="step"
      :in-contract="inContract"
    >
      <template #response>
        <component
          :is="showCase ? CaseView : ResultSide"
          :editor-key="key"
          :placement="shown.shown"
          @place="windows.togglePlacement(zoneId)"
          @detach="windows.detachResult()"
        />
      </template>
    </RequestEditor>
  </div>
</template>

<style scoped>
.request-pane {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--color-surface);
}

.request-pane__missing,
.request-pane__loading {
  margin: 2rem auto;
  text-align: center;
  color: var(--color-muted);
}
</style>
