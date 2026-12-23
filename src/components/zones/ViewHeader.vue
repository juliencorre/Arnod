<script setup lang="ts">
/**
 * En-tête commun de la vue d'un dossier et de l'onglet d'un test (étude des parcours : T5, T9, X7,
 * X8 ; écrans 4.1-a bis, 4.2-a, 5.2-d), sur une ligne : la nature (« TEST »), le dossier parent,
 * le titre modifiable sur place (`EditableTitle`, validé par Entrée ou à la sortie du champ), les
 * étiquettes, les actions propres à la vue (slot `actions`), la pastille d'environnement juste
 * avant « ▶ Exécuter… » (bouton plein) et le menu ⋯. Dessous, la ligne propre à la vue (slot
 * `summary`). `block` donne aussi aux éléments les classes de la vue (`folder__title-row`…).
 */
import { useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import EditableTitle from "@/components/ui/EditableTitle.vue";
import type { MenuItem } from "@/components/ui/menu";
import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import TagsEditor from "@/components/workbench/TagsEditor.vue";

withDefaults(
  defineProps<{
    projectId: string;
    /** Bloc de la vue (`folder`, `test`) : préfixe des classes ajoutées aux éléments. */
    block: string;
    /** Nom affiché dans le titre. */
    name: string;
    /** Nom accessible du titre (« Nom du dossier »). */
    titleLabel: string;
    /** Identifiant du titre, pour `aria-labelledby` de la vue. */
    titleId: string;
    /** Dossier parent, ou « Référentiel de tests ». */
    parent: string;
    /** Nature en tête (« TEST »), absente pour un dossier. */
    badge?: string;
    /** Nom accessible des étiquettes. */
    tagsLabel: string;
    /** « ▶ Exécuter le dossier », « ▶ Exécuter le test ». */
    runLabel: string;
    /** Une exécution est en cours : « ▶ Exécuter… » attend. */
    running?: boolean;
    /** Rien à exécuter encore (test sans étape). */
    empty?: boolean;
    menu: MenuItem[];
    /** Nom accessible du menu ⋯ et de son bouton. */
    menuLabel: string;
  }>(),
  { badge: undefined, running: false, empty: false },
);
const tags = defineModel<string[]>("tags", { required: true });
const emit = defineEmits<{ rename: [name: string]; run: []; menu: [id: string] }>();

const title = useTemplateRef<InstanceType<typeof EditableTitle>>("title");

defineExpose({
  /** Rend le nom retenu (renommage refusé par le cœur). */
  reset: () => title.value?.reset(),
  /** Place le curseur dans le titre, nom sélectionné. */
  focusTitle: () => title.value?.focus(),
});
</script>

<template>
  <header class="view-head" :class="`${block}__head`">
    <div class="view-head__row" :class="`${block}__title-row`">
      <span v-if="badge" class="view-head__badge" :class="`${block}__badge`">{{ badge }}</span>
      <span class="view-head__crumbs" :class="`${block}__crumbs`"
        >{{ parent }}<span aria-hidden="true"> ›</span></span
      >
      <h2 :id="titleId" class="view-head__title" :class="`${block}__title`">
        <EditableTitle
          ref="title"
          :name="name"
          :label="titleLabel"
          @commit="emit('rename', $event)"
        />
      </h2>
      <div class="view-head__tags" :class="`${block}__tags`">
        <TagsEditor v-model="tags" :project-id="projectId" :label="tagsLabel" compact />
      </div>
      <span class="view-head__spacer" :class="`${block}__spacer`" />
      <slot name="actions" />
      <EnvironmentChip :project-id="projectId" />
      <BaseButton variant="primary" :disabled="running || empty" @click="emit('run')">
        {{ runLabel }}
      </BaseButton>
      <BaseMenu :items="menu" :label="menuLabel" align="end" @select="emit('menu', $event)">
        <template #trigger="{ attrs }">
          <button
            type="button"
            class="view-head__more"
            :class="`${block}__more`"
            v-bind="attrs"
            :aria-label="menuLabel"
            :title="menuLabel"
          >
            ⋯
          </button>
        </template>
      </BaseMenu>
    </div>
    <slot name="summary" />
  </header>
</template>

<style scoped>
.view-head {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.view-head__row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

/* Nature de la vue (« TEST »), comme l'onglet de la zone. */
.view-head__badge {
  flex: none;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

/* Fil court : le dossier parent, en petit, avant le titre (T5). */
.view-head__crumbs {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.view-head__title {
  min-width: 0;
  margin: 0 0 0 -0.25rem;
  font-size: var(--text-title);
  font-weight: 600;
}

/* Le titre d'une vue, à la taille d'un titre d'onglet. */
.view-head__title :deep(.editable-title) {
  font-size: var(--text-title);
}

.view-head__tags {
  min-width: 0;
}

.view-head__spacer {
  flex: 1;
}

.view-head__more {
  min-width: var(--control-md);
  min-height: var(--control-md);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.view-head__more:hover,
.view-head__more[aria-expanded="true"] {
  background-color: var(--color-chip);
}

.view-head__more:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
