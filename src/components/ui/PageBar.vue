<script setup lang="ts">
/**
 * Barre d'une page ouverte dans un onglet (docs/plan-meme-barre.md, R1 à R3, MB1), la même partout.
 * À gauche : d'où la page vient, son titre, puis un ou deux faits. À droite, dans cet ordre : ce qui
 * n'est là que lorsqu'il sert et les actions en contour (`actions`), « ? » (`help`), « ⋯ », puis
 * l'action principale (`main`), toujours au bord.
 *
 * Rien de destructeur n'y est posé : « Supprimer » est la dernière entrée du « ⋯ ».
 *
 * La même en tête d'un détail, à côté d'une liste (`heading="h3"`, docs/plan-recette-courte.md, R5) :
 * sans trait dessous, un long titre sur plusieurs lignes.
 *
 * Quand la place manque, `reduced` puis `narrow` disent au parent de ne garder que l'essentiel ; la
 * provenance se réduit au parent direct, puis s'efface. Le titre garde toujours de quoi se lire : si
 * tout ne tient pas à côté de lui, les commandes passent ensemble sur une seconde ligne.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef } from "vue";

import EditableTitle from "@/components/ui/EditableTitle.vue";
import HelpButton from "@/components/ui/HelpButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MoreMenu from "@/components/ui/MoreMenu.vue";
import type { PageCrumb } from "@/components/ui/pageBar";
import { useNarrow } from "@/composables/useNarrow";
import { vTitleIfCut } from "@/lib/truncate";

const props = withDefaults(
  defineProps<{
    /** Identifiant du titre, pour `aria-labelledby` de la page. */
    titleId: string;
    title: string;
    /** Niveau du titre : `h1` pour une vue qui occupe toute la fenêtre, `h3` pour un détail. */
    heading?: "h1" | "h2" | "h3";
    /** Le titre se renomme sur place : nom accessible du champ (« Nom du test »). */
    editable?: string;
    /** Mot fixe devant un titre modifiable (« Campagne »). */
    prefix?: string;
    /** Infobulle du titre, si elle dit plus que lui (le chemin d'un fichier). */
    hint?: string;
    /** Identifiant devant le titre (« EX-PAI-012 »). */
    code?: string;
    crumbs?: readonly PageCrumb[];
    /** Commandes du « ⋯ » ; sans elles, pas de « ⋯ ». */
    menu?: MenuItem[];
    menuLabel?: string;
    helpLabel?: string;
  }>(),
  {
    heading: "h2",
    editable: undefined,
    prefix: undefined,
    hint: undefined,
    code: undefined,
    crumbs: () => [],
    menu: () => [],
    menuLabel: "Autres actions",
    helpLabel: undefined,
  },
);
const emit = defineEmits<{
  /** Titre validé (Entrée ou sortie du champ). */
  rename: [name: string];
  /** Entrée du « ⋯ » choisie. */
  menu: [id: string];
  /** Le « ⋯ » s'ouvre. */
  menuOpened: [];
}>();

/** Largeurs, en rem, sous lesquelles la barre s'écourte. */
const REDUCED = 46;
const NARROW = 34;
const bar = useTemplateRef<HTMLElement>("bar");
const reduced = useNarrow(() => bar.value, REDUCED);
const narrow = useNarrow(() => bar.value, NARROW);

/** D'où vient la page : à l'étroit, le parent direct, puis rien. */
const shownCrumbs = computed(() => {
  if (narrow.value) return [];
  return reduced.value ? props.crumbs.slice(-1) : props.crumbs;
});

const field = useTemplateRef<InstanceType<typeof EditableTitle>>("field");

/** Le curseur dans le titre ; après le menu, qui rend d'abord le focus à son bouton. */
function rename(): void {
  void nextTick(() => field.value?.focus());
}

/** F2, où que soit le focus dans la page, si le « ⋯ » l'annonce. */
function onPageKeydown(event: KeyboardEvent): void {
  if (event.key !== "F2" || !props.editable || event.defaultPrevented) return;
  if (!props.menu.some((item) => item.shortcut === "F2")) return;
  event.preventDefault();
  rename();
}

let page: HTMLElement | null = null;
onMounted(() => {
  page = bar.value?.closest<HTMLElement>(".page") ?? null;
  page?.addEventListener("keydown", onPageKeydown);
});
onBeforeUnmount(() => page?.removeEventListener("keydown", onPageKeydown));

/**
 * `rename` : « Renommer » du « ⋯ » ; `reset` : un nom refusé par le cœur.
 * `reduced`, `narrow` : la page range alors sous « ⋯ » ce qui ne tient plus dans la barre.
 */
defineExpose({
  rename,
  reset: () => field.value?.reset(),
  reduced,
  narrow,
});
</script>

<template>
  <header ref="bar" class="page-bar" :class="{ 'page-bar--detail': heading === 'h3' }">
    <span v-if="shownCrumbs.length > 0" class="page-bar__crumbs">
      <template v-for="(crumb, index) in shownCrumbs" :key="index">
        <button
          v-if="crumb.open"
          type="button"
          class="page-bar__crumb page-bar__crumb--link"
          :title="crumb.title ?? `Ouvrir « ${crumb.label} »`"
          @click="crumb.open()"
        >
          {{ crumb.label }}
        </button>
        <span v-else class="page-bar__crumb" :title="crumb.title">{{ crumb.label }}</span>
        <span class="page-bar__separator" aria-hidden="true">{{ " ›" }}</span>
      </template>
    </span>
    <span v-if="code" class="page-bar__code">{{ code }}</span>
    <component
      :is="heading"
      :id="titleId"
      class="page-bar__title"
      :class="{
        'page-bar__title--field': editable && !prefix,
        'page-bar__title--entry': $slots.title,
      }"
    >
      <slot name="title">
        <span v-if="prefix" class="page-bar__prefix">{{ `${prefix} ` }}</span>
        <EditableTitle
          v-if="editable"
          ref="field"
          :name="title"
          :label="editable"
          @commit="emit('rename', $event)"
        />
        <span v-else-if="hint" class="page-bar__name" :title="hint">{{ title }}</span>
        <span v-else v-title-if-cut class="page-bar__name">{{ title }}</span>
      </slot>
    </component>
    <slot name="facts" :reduced="reduced" :narrow="narrow" />
    <div class="page-bar__end">
      <slot name="actions" :reduced="reduced" :narrow="narrow" />
      <HelpButton v-if="$slots.help" :label="helpLabel"><slot name="help" /></HelpButton>
      <MoreMenu
        v-if="menu.length > 0"
        class="page-bar__more"
        :items="menu"
        :label="menuLabel"
        @select="emit('menu', $event)"
        @opened="emit('menuOpened')"
      />
      <slot name="main" :reduced="reduced" :narrow="narrow" />
    </div>
  </header>
</template>

<style scoped>
/*
 * Chaque élément part de sa largeur utile (`flex-basis`) et grandit jusqu'à celle de son texte
 * (`max-width: max-content`), le titre d'abord ; une seconde ligne ne sert que si ces largeurs utiles
 * ne tiennent pas sur la première.
 */
.page-bar {
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  min-height: 3.25rem;
  padding: 0.5rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-surface);
}

.page-bar__crumbs {
  display: flex;
  flex: 10 1 5rem;
  align-items: center;
  max-width: max-content;
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
}

.page-bar__crumb {
  flex: 0 1 auto;
  min-width: 1.5rem;
  max-width: 10rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

.page-bar__crumb--link {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  color: inherit;
  background: none;
  cursor: pointer;
}

.page-bar__crumb--link:hover {
  text-decoration: underline;
  color: var(--color-text);
}

.page-bar__crumb--link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.page-bar__separator {
  flex: none;
  white-space: pre;
}

.page-bar__separator + .page-bar__crumb {
  margin-left: 0.25rem;
}

.page-bar__code {
  flex: none;
  padding: 0.0625rem 0.4375rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  white-space: nowrap;
  background-color: var(--color-surface);
}

.page-bar__title {
  display: flex;
  flex: 1000 1 12rem;
  align-items: center;
  min-width: 0;
  min-height: var(--control-sm);
  max-width: max-content;
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

/* Le champ a une marge intérieure : son texte reste aligné sur celui d'un titre simple. */
.page-bar__title--field {
  margin-left: -0.25rem;
}

/* La marge intérieure du champ le sépare déjà de ce mot. */
.page-bar__prefix {
  flex: none;
}

/* Un titre à saisir (`title`) prend la place libre. */
.page-bar__title--entry {
  max-width: none;
}

/* Un état se lit en entier ; un simple fait se coupe. */
.page-bar > :deep(.fact--muted) {
  flex: 10 1 5rem;
  max-width: max-content;
}

.page-bar__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* En tête d'un détail : rien ne le sépare de ce qui suit, et tout s'aligne sur sa première ligne. */
.page-bar--detail {
  align-items: baseline;
  min-height: 0;
  padding: 0.75rem 1.25rem 0;
  border-bottom: 0;
}

.page-bar--detail .page-bar__name {
  white-space: normal;
  overflow-wrap: anywhere;
}

/* Les commandes restent ensemble, au bord droit, sur la première ligne ou la seconde. */
.page-bar__end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.25rem 0.5rem;
  margin-left: auto;
}

.page-bar__end > :deep(button) {
  flex: none;
  white-space: nowrap;
}
</style>
