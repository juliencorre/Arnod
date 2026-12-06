<script setup lang="ts">
/**
 * En-tête d'une section d'un projet dans la barre latérale (I1) : icône, nom, nombre
 * d'éléments, puis ses actions (slot). Aligné sur la colonne de tête des lignes du projet.
 * Avec `expanded`, la section se replie (docs/plan-mvp-d-barre-laterale.md, D1) : un chevron
 * sous la pastille du projet, l'icône et le nom décalés d'un retrait, sur les lignes de la
 * section ; l'en-tête entier est un bouton (`aria-expanded`) qui émet `toggle`. Le nombre n'est
 * montré que replié : déplié, le contenu le montre, et le nom garde sa place.
 *
 * Maquette 1.2-h (variante en bandes) : dépliée, la section s'ouvre en bande (`band--open`,
 * fond de la zone principale, défini par `AppSidebar`) dont l'en-tête est la tête, sur le fond
 * des pastilles, coins du haut arrondis ; au défilement, la tête reste collée en haut de la liste,
 * avec un trait dessous (`section-head--stuck`).
 */
import { onBeforeUnmount, useTemplateRef, watch } from "vue";

import SectionIcon from "./SectionIcon.vue";
import type { SectionIconName } from "./sectionIcons";

const props = defineProps<{
  icon: SectionIconName;
  title: string;
  count?: number;
  expanded?: boolean;
}>();
defineEmits<{ toggle: [] }>();
defineSlots<{ default?(): unknown }>();

const head = useTemplateRef<HTMLElement>("head");
let observer: IntersectionObserver | null = null;

/** Conteneur qui défile autour de la tête : la barre latérale. */
function scroller(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
  }
  return null;
}

/**
 * Tête collée : placée à -1 px, elle n'est plus entièrement visible dans la liste qui défile dès
 * qu'elle colle ; l'observateur pose alors le trait dessous.
 */
function observe(): void {
  observer?.disconnect();
  observer = null;
  const element = head.value;
  if (!element || !props.expanded || typeof IntersectionObserver === "undefined") {
    element?.classList.remove("section-head--stuck");
    return;
  }
  observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry) return;
      const stuck =
        entry.intersectionRatio < 1 && entry.boundingClientRect.top <= (entry.rootBounds?.top ?? 0);
      element.classList.toggle("section-head--stuck", stuck);
    },
    { root: scroller(element), threshold: [1] },
  );
  observer.observe(element);
}

watch([head, () => props.expanded], observe, { flush: "post" });
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div ref="head" class="section-head" :class="{ 'section-head--open': expanded === true }">
    <button
      v-if="expanded !== undefined"
      type="button"
      class="section-head__toggle"
      :aria-expanded="expanded"
      @click="$emit('toggle')"
    >
      <span class="section-head__chevron" aria-hidden="true">{{ expanded ? "▾" : "▸" }}</span>
      <span class="section-head__lead" aria-hidden="true">
        <SectionIcon :name="icon" />
      </span>
      <h3 class="section-head__title">{{ title }}</h3>
      <span v-if="!expanded && count !== undefined && count > 0" class="section-head__count">{{
        count
      }}</span>
    </button>
    <template v-else>
      <span class="section-head__lead" aria-hidden="true">
        <SectionIcon :name="icon" />
      </span>
      <h3 class="section-head__title">{{ title }}</h3>
      <span v-if="count !== undefined && count > 0" class="section-head__count">{{ count }}</span>
    </template>
    <span class="section-head__actions"><slot /></span>
  </div>
</template>

<style scoped>
.section-head {
  display: flex;
  align-items: center;
  gap: var(--tree-gap, 0.5rem);
  min-height: 1.875rem;
  margin-top: 0.25rem;
  padding: 0 var(--tree-pad, 0.375rem) 0
    calc(var(--tree-pad, 0.375rem) + var(--tree-indent, 1.25rem));
}

/* L'icône occupe la colonne de la pastille du projet ; le nom s'aligne sur celui du projet. */
.section-head__lead {
  display: grid;
  flex: none;
  place-items: center;
  width: calc(var(--tree-lead, 2.5rem) - var(--tree-indent, 1.25rem));
  color: var(--color-muted);
}

.section-head__title {
  margin: 0;
  overflow: hidden;
  font-size: var(--text-body);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text);
}

.section-head__count {
  flex: none;
  font: 400 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

/* Section repliable : chevron, icône, nom et nombre forment un seul bouton. */
.section-head__toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--tree-gap, 0.5rem);
  min-width: 0;
  min-height: 1.875rem;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
}

.section-head__toggle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.section-head__chevron {
  flex: none;
  width: var(--tree-indent, 1.25rem);
  margin-right: calc(0px - var(--tree-gap, 0.5rem));
  font-size: var(--text-small);
  text-align: center;
  color: var(--color-muted);
}

/* 1.2-h : tête de la bande d'une section dépliée, à toute la largeur de la bande. */
.section-head--open {
  position: sticky;
  top: -1px;
  z-index: 1;
  margin: 0 -0.125rem;
  padding-right: calc(var(--tree-pad, 0.375rem) + 0.125rem);
  padding-left: calc(var(--tree-pad, 0.375rem) + var(--tree-indent, 1.25rem) + 0.125rem);
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  background-color: var(--color-chip);
}

.section-head--stuck {
  box-shadow: 0 1px 0 var(--color-border);
}

.section-head__actions {
  display: flex;
  flex: none;
  margin-left: auto;
}
</style>
