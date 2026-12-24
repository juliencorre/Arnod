<script setup lang="ts">
/**
 * « ? » : l'aide d'une page, une au plus (docs/plan-meme-barre.md, R8, MB5 ; motif X3 de l'étude des
 * parcours). Un clic montre un court texte sous le bouton, sans décaler la page ; un second clic, un
 * clic ailleurs ou Échap le referment. Une conséquence s'écrit dans un libellé ou une notification,
 * jamais seulement ici.
 */
import { nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from "vue";

import { usePlacement } from "@/composables/usePlacement";

withDefaults(
  defineProps<{
    /** Ce que l'aide explique (« À propos des environnements »). */
    label?: string;
  }>(),
  { label: "Aide sur cette page" },
);

const id = useId();
const root = useTemplateRef<HTMLElement>("root");
const text = useTemplateRef<HTMLElement>("text");
const opened = ref(false);
const { style, place, reset } = usePlacement(
  () => root.value,
  () => text.value,
  "end",
  6,
);

function onOutside(event: PointerEvent): void {
  if (!(event.target instanceof Node) || !root.value?.contains(event.target)) close();
}

function listen(on: boolean): void {
  if (on) document.addEventListener("pointerdown", onOutside, true);
  else document.removeEventListener("pointerdown", onOutside, true);
}

function close(): void {
  opened.value = false;
  reset();
  listen(false);
}

function toggle(): void {
  if (opened.value) {
    close();
    return;
  }
  opened.value = true;
  listen(true);
  void nextTick(() => {
    if (opened.value) place();
  });
}

/** Échap referme l'aide seule, pas la fenêtre qui la contient. */
function onEscape(event: KeyboardEvent): void {
  if (!opened.value) return;
  event.preventDefault();
  event.stopPropagation();
  close();
  root.value?.querySelector("button")?.focus();
}

onBeforeUnmount(() => {
  listen(false);
});
</script>

<template>
  <div ref="root" class="help" @keydown.esc="onEscape">
    <button
      type="button"
      class="help__button"
      :aria-label="label"
      :title="label"
      :aria-expanded="opened"
      :aria-controls="id"
      @click="toggle"
    >
      ?
    </button>
    <div v-show="opened" :id="id" ref="text" class="help__text" :style="style">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.help {
  display: inline-flex;
  flex: none;
}

.help__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.help__button:is(:hover, [aria-expanded="true"]) {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.help__button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.help__text {
  position: fixed;
  z-index: 20;
  box-sizing: border-box;
  width: max-content;
  max-width: min(22rem, calc(100vw - 1rem));
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  font-size: var(--text-body);
  font-weight: 400;
  line-height: 1.5;
  text-align: left;
  white-space: normal;
  color: var(--color-text);
  background: var(--color-surface);
  box-shadow: var(--shadow-popover);
}

.help__text :slotted(p) {
  margin: 0;
}

.help__text :slotted(p + p) {
  margin-top: 0.5rem;
}
</style>
