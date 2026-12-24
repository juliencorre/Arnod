<script setup lang="ts">
/**
 * « Plus » (1.2-d bis, R21) : les sections disponibles et masquées du projet, chacune avec sa
 * raison d'être et « Afficher » ; une section s'affiche seule à sa première utilisation. Dans
 * cette version, « Plus » ne propose que les Templates (Q7) ; les autres viennent avec la leur.
 */
import { computed, ref } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { MORE_SECTIONS, useTemplatesStore } from "@/stores/templates";

const props = defineProps<{ projectId: string; name: string }>();

const templates = useTemplatesStore();
const guard = useGuard();
const open = ref(false);
const hidden = computed(() =>
  MORE_SECTIONS.filter((s) => !templates.sectionShown(props.projectId, s.id)),
);
</script>

<template>
  <div v-if="hidden.length > 0" class="more">
    <button
      type="button"
      class="more__toggle"
      :aria-expanded="open"
      :aria-label="`Plus, ${countLabel(hidden.length, 'section', 'sections')} de ${name}`"
      @click="open = !open"
    >
      <svg class="more__chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path :d="open ? 'M2.5 4.5 6 8l3.5-3.5' : 'M4.5 2.5 8 6l-3.5 3.5'" />
      </svg>
      <span class="more__title">Plus</span>
      {{ " " }}
      <span class="more__count">{{ hidden.length }}</span>
    </button>
    <ul v-if="open" class="more__list">
      <li v-for="section in hidden" :key="section.id" class="more__item">
        <span class="more__name">{{ section.title }}</span>
        <span class="more__hint">{{ section.hint }}</span>
        <BaseButton
          variant="link"
          :aria-label="`Afficher ${section.title}`"
          @click="guard(() => templates.showSection(projectId, section.id, true))"
          >Afficher</BaseButton
        >
      </li>
      <li class="more__note">Une section s'affiche seule à sa première utilisation.</li>
    </ul>
  </div>
</template>

<style scoped>
.more__toggle {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0 calc(var(--tree-pad) + var(--tree-indent));
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.more__toggle:hover {
  background: var(--tree-hover);
}

.more__toggle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

/* 1.2-h : le chevron dans la colonne des icônes des sections. */
.more__chevron {
  flex: none;
  width: 1rem;
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.more__title {
  font-weight: 600;
}

.more__count {
  margin-left: auto;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
}

.more__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.more__item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.5rem;
  padding: 0.25rem var(--tree-pad) 0.25rem calc(var(--tree-pad) + var(--tree-indent) * 2);
}

.more__name {
  font-weight: 600;
}

.more__hint,
.more__note {
  flex-basis: 100%;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.more__note {
  padding: 0.25rem var(--tree-pad) 0.25rem calc(var(--tree-pad) + var(--tree-indent) * 2);
}
</style>
