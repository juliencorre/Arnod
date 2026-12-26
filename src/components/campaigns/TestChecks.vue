<script setup lang="ts">
/**
 * Tests à cocher, rangés sous leur dossier : ceux d'une campagne choisis « À la main » (6.3-b bis), et
 * ceux qu'elle joue sur un environnement (6.3-c ter).
 */
import { computed, useId } from "vue";

import { testGroups, type TestChoice } from "@/lib/campaigns";

const props = defineProps<{
  /** Ce que l'on coche, pour un lecteur d'écran. */
  label: string;
  tests: readonly TestChoice[];
  /** Chemins des tests cochés. */
  checked: readonly string[];
}>();
const emit = defineEmits<{ toggle: [path: string, on: boolean] }>();

const id = useId();
const groups = computed(() => testGroups(props.tests));
const on = computed(() => new Set(props.checked));

function toggle(path: string, event: Event): void {
  emit("toggle", path, (event.target as HTMLInputElement).checked);
}
</script>

<template>
  <div class="checks" role="group" :aria-label="label">
    <div
      v-for="(group, index) in groups"
      :key="group.folder"
      class="checks__group"
      role="group"
      :aria-labelledby="group.folder ? `${id}-${index}` : undefined"
    >
      <p v-if="group.folder" :id="`${id}-${index}`" class="caption">{{ group.folder }}</p>
      <label v-for="test in group.tests" :key="test.path" class="checks__test">
        <input type="checkbox" :checked="on.has(test.path)" @change="toggle(test.path, $event)" />
        <span class="checks__name">{{ test.name }}</span>
        {{ " " }}
        <span v-if="test.version" class="page__chip">{{ test.version }}</span>
        {{ " " }}
        <span v-if="test.note" class="page__end checks__note">{{ test.note }}</span>
      </label>
    </div>
  </div>
</template>

<style scoped>
.checks {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.checks__test {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-sm);
  cursor: pointer;
}

.checks__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.checks__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
