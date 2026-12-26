<script setup lang="ts">
/**
 * En-tête d'une section d'un projet dans la barre latérale (I1, maquette 1.2-h) : icône sous le
 * nom du projet, nom, nombre d'éléments au bord droit, puis ses actions (slot). Avec `expanded`,
 * la section est un arbre qui se replie (docs/plan-mvp-d-barre-laterale.md, D1) : un chevron après
 * le nom, l'en-tête entier est un bouton (`aria-expanded`) qui émet `toggle`. Replié, le nombre au
 * bord droit, les actions au survol ou au focus ; déplié, les actions (« + ») à sa place. Sans
 * `expanded`, une page : ni chevron ni bande.
 *
 * Maquette 1.2-h (variante en bandes) : dépliée, la section s'ouvre en bande (`band--open`,
 * fond de la zone principale, défini par `AppSidebar`) dont l'en-tête est la tête, sur le fond
 * des pastilles, coins du haut arrondis ; au défilement, la tête reste collée en haut de la liste,
 * avec un trait dessous (`section-head--stuck`).
 *
 * Repliée, elle se déplie quand on s'y arrête en glissant (`v-spring`).
 */
import { onBeforeUnmount, useTemplateRef, watch } from "vue";

import { vSpring } from "@/composables/useSpringOpen";

import SectionIcon from "./SectionIcon.vue";
import type { SectionIconName } from "./sectionIcons";

const props = defineProps<{
  icon: SectionIconName;
  title: string;
  count?: number;
  expanded?: boolean;
}>();
const emit = defineEmits<{ toggle: [] }>();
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
  <div
    ref="head"
    v-spring="
      expanded === false
        ? () => {
            emit('toggle');
          }
        : null
    "
    class="section-head"
    :class="{
      'section-head--open': expanded === true,
      'section-head--closed': expanded === false,
    }"
  >
    <button
      v-if="expanded !== undefined"
      type="button"
      class="section-head__toggle"
      :aria-expanded="expanded"
      @click="emit('toggle')"
    >
      <span class="section-head__lead" aria-hidden="true">
        <SectionIcon :name="icon" />
      </span>
      <h3 class="section-head__title">{{ title }}</h3>
      <svg
        class="section-head__chevron"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        aria-hidden="true"
      >
        <path d="M4.5 2.5 8 6l-3.5 3.5" />
      </svg>
      <span v-if="!expanded && count !== undefined && count > 0" class="section-head__count">{{
        count
      }}</span>
    </button>
    <div v-else class="section-head__page">
      <span class="section-head__lead" aria-hidden="true">
        <SectionIcon :name="icon" />
      </span>
      <h3 class="section-head__title">{{ title }}</h3>
      <span v-if="count !== undefined && count > 0" class="section-head__count">{{ count }}</span>
    </div>
    <span class="section-head__actions"><slot /></span>
  </div>
</template>

<style scoped>
/* 1.2-h : 28 px de haut ; l'icône (16 px) sous le nom du projet, le nom sur les lignes de l'arbre. */
.section-head {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-height: var(--control-sm);
}

.section-head__toggle,
.section-head__page {
  box-sizing: border-box;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad, 0.375rem) 0
    calc(var(--tree-pad, 0.375rem) + var(--tree-indent, 1.25rem));
  border: none;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
}

.section-head__toggle {
  cursor: pointer;
}

.section-head__toggle:hover {
  background: var(--tree-hover);
}

.section-head__toggle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.section-head__lead {
  display: grid;
  flex: none;
  place-items: center;
  width: 1rem;
  height: 1rem;
  color: var(--color-muted);
}

.section-head--open .section-head__lead {
  color: var(--color-link);
}

.section-head__title {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: var(--text-body);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text);
}

/* Chevron de l'arbre, après le nom (1.2-h). */
.section-head__chevron {
  flex: none;
  width: var(--tree-lead, 0.875rem);
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.section-head__count {
  flex: none;
  margin-left: auto;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}

.section-head__actions {
  display: flex;
  flex: none;
  align-items: center;
}

/* Arbre replié : le nombre au bord droit, les actions au survol ou au focus seulement. */
.section-head--closed .section-head__actions {
  display: none;
}

.section-head--closed:hover .section-head__actions,
.section-head--closed:focus-within .section-head__actions {
  display: flex;
}

/* 1.2-h : tête de la bande d'une section dépliée, 4 px plus large que ses lignes de chaque côté. */
.section-head--open {
  position: sticky;
  top: -1px;
  z-index: 1;
  margin: 0 -0.25rem;
  padding: 0 0.25rem;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  background-color: var(--color-chip);
}

.section-head--stuck {
  box-shadow: 0 1px 0 var(--color-border);
}

.section-head--open .section-head__chevron {
  transform: rotate(90deg);
}

@media (prefers-reduced-motion: no-preference) {
  .section-head__chevron {
    transition: transform 160ms var(--ease-settle);
  }
}
</style>
