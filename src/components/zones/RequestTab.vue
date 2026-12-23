<script setup lang="ts">
/**
 * Onglet d'une requête (docs/plan-requete-allegee.md, RA1, RA12) : l'éditeur tient la ligne de
 * titre et l'adresse sur toute la largeur, puis l'envoi et la réponse, côte à côte ou l'un sous
 * l'autre (F6). En automatique, la réponse passe dessous quand la zone fait moins de 53,75 rem de
 * large (860 px par défaut). Quand la réponse a sa fenêtre, l'onglet ne montre que l'envoi
 * (docs/plan-resultat-detachable.md, R3).
 *
 * Le « ⋯ » de la réponse, Ctrl+J et le menu Fenêtre la mettent dessous ou à côté (lot F, 1.4-j) ;
 * revenir au côté que donnerait l'automatique rend la place automatique.
 *
 * Section « Données » de l'éditeur ouverte et cas pas encore envoyés (4.7-a) : la réponse montre le
 * cas choisi.
 */
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import ConflictPanel from "@/components/workbench/ConflictPanel.vue";
import CaseView from "@/components/workbench/CaseView.vue";
import RequestEditor from "@/components/workbench/RequestEditor.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import ResultSide from "@/components/zones/ResultSide.vue";
import { useTabActions } from "@/composables/useTabActions";
import { useDatasetsStore } from "@/stores/datasets";
import { useEditorViewStore } from "@/stores/editorView";
import { type ShownPlacement, useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { Placement } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  zoneId: string;
  projectId: string;
  path: string;
  placement: Placement;
}>();

/** Largeur sous laquelle la réponse passe dessous en automatique. */
const NARROW_REM = 53.75;

const workbench = useWorkbenchStore();
const windows = useWindowsStore();
const tabs = useTabActions();
const root = useTemplateRef<HTMLElement>("root");
const narrow = ref(false);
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

let observer: ResizeObserver | null = null;
onMounted(() => {
  if (typeof ResizeObserver !== "undefined" && root.value) {
    observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width === undefined || width <= 0) return;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      narrow.value = width < NARROW_REM * rem;
    });
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());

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

/** Lot I : « Fermer l'onglet » d'une requête supprimée hors d'Arnod, brouillon abandonné. */
async function closeRemoved(): Promise<void> {
  if (await windows.close(props.tabId)) workbench.discardRemoved(key.value);
}
</script>

<template>
  <div ref="root" class="request-tab">
    <div v-if="editor?.loadError" class="request-tab__missing" role="alert">
      <p>{{ editor.loadError }}</p>
      <BaseButton @click="tabs.close(tabId)">Fermer l'onglet</BaseButton>
    </div>
    <p v-else-if="!editor?.draft" class="request-tab__loading">Chargement…</p>
    <!-- Lot I : brouillon en conflit avec le disque, ou fichier supprimé hors d'Arnod. -->
    <ConflictPanel
      v-else-if="editor.conflict || editor.removedOnDisk"
      :editor-key="key"
      @close="closeRemoved"
    />
    <RequestEditor v-else :editor-key="key" :stacked="below" :alone="windows.resultDetached">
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
.request-tab {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  background: var(--color-surface);
}

.request-tab__missing,
.request-tab__loading {
  margin: 2rem auto;
  text-align: center;
  color: var(--color-muted);
}
</style>
