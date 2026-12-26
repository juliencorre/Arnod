<script setup lang="ts">
/**
 * Un fait dans la barre d'une page (docs/plan-meme-barre.md, R1) : le dernier résultat, un état, un
 * nombre, en petit texte après le titre. `action` en fait un lien ; son infobulle et son nom disent
 * où il mène (« Voir le run »). `ago`, « il y a 5 min », s'efface le premier quand la place manque
 * (`short`) : il reste dans l'infobulle. `spoken` remplace à voix haute un texte abrégé (« ✕ 24/28 »).
 */
import { computed } from "vue";

import { vTitleIfCut } from "@/lib/truncate";

const props = withDefaults(
  defineProps<{
    text: string;
    tone?: "ok" | "ko" | "running" | "muted";
    ago?: string;
    short?: boolean;
    /** Ce que fait un clic ; sans elle, un simple texte. */
    action?: string;
    spoken?: string;
  }>(),
  { tone: "muted", ago: "", short: false, action: undefined, spoken: undefined },
);
const emit = defineEmits<{ open: [] }>();

const hint = computed(() =>
  props.short ? [`${props.text} ${props.ago}`.trim(), props.action].join(" · ") : props.action,
);
/** Le même texte, au milieu d'un nom lu à voix haute. */
const leads = computed(() =>
  props.action ? props.action.charAt(0).toLowerCase() + props.action.slice(1) : "",
);
</script>

<template>
  <button
    v-if="action"
    type="button"
    class="fact fact--link"
    :class="`fact--${tone}`"
    :title="hint"
    @click="emit('open')"
  >
    <span :aria-hidden="spoken ? 'true' : undefined">{{ text }}</span><span
      v-if="spoken"
      class="visually-hidden"
      >{{ spoken }}</span
    ><span v-if="ago && !short" class="fact__ago">{{ ` ${ago}` }}</span
    ><span class="visually-hidden">, {{ leads }}</span>
  </button>
  <span v-else v-title-if-cut class="fact" :class="`fact--${tone}`"
    ><span :aria-hidden="spoken ? 'true' : undefined">{{ text }}</span
    ><span v-if="spoken" class="visually-hidden">{{ spoken }}</span
    ><span v-if="ago && !short" class="fact__ago">{{ ` ${ago}` }}</span></span
  >
</template>

<style scoped>
.fact {
  flex: 0 1 auto;
  min-width: 1.5rem;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.fact--link {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  cursor: pointer;
}

.fact--link:hover {
  text-decoration: underline;
}

.fact--link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

/* Un résultat se lit d'abord ; un simple fait reste en texte courant. */
.fact--ok,
.fact--ko,
.fact--running,
.fact--link {
  font-weight: 600;
}

.fact--ok {
  color: var(--color-success);
}

.fact--ko {
  color: var(--color-danger);
}

.fact--running {
  color: var(--color-link);
}

.fact__ago {
  font-weight: 400;
  color: var(--color-muted);
}
</style>
