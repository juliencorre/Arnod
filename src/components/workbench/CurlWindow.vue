<script setup lang="ts">
/**
 * « Copier en cURL » (docs/plan-mvp-b-saisie-curl.md, CU1 à CU4 ; docs/plan-requete-allegee.md,
 * RA2 ; écran 5.1-b quater) : la commande de la requête, variables résolues, secrets remplacés par
 * une variable du shell. Ouverte par le menu ⋯ de la requête ou Ctrl+Maj+C (`open`), qui la copient
 * aussitôt ; posée sous le bouton ⋯, hors de la zone (qui coupe ce qui déborde). Échap la ferme et
 * rend le focus.
 */
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useInputStore } from "@/stores/input";
import { useToastStore } from "@/stores/toasts";
import type { CurlCopy } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const inputs = useInputStore();
const toasts = useToastStore();
const shown = ref(false);
const curl = ref<CurlCopy | null>(null);
const error = ref<string | null>(null);
const box = useTemplateRef<HTMLElement>("box");
/** Bouton sous lequel la fenêtre se pose, et qui reprend le focus. */
let anchor: HTMLElement | null = null;

/** Morceaux de la commande : les variables du shell (`$TOKEN`) sont mises en évidence. */
const parts = computed(() =>
  (curl.value?.command ?? "")
    .split(/(\$\{?[A-Z_][A-Z0-9_]*\}?)/)
    .map((text) => ({ text, variable: /^\$\{?[A-Z_]/.test(text) })),
);
const variables = computed(() =>
  parts.value.filter((p) => p.variable).map((p) => p.text.replace(/[{}]/g, "")),
);

const place = ref<{ top: string; left: string }>({ top: "0", left: "0" });

/** Sous le bouton, son bord droit aligné sur le sien, sans sortir de la fenêtre. */
function position(): void {
  const rect = anchor?.getBoundingClientRect();
  if (!rect) return;
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.min(30 * rem, window.innerWidth - 2 * rem);
  const left = Math.max(rem, Math.min(rect.right - width, window.innerWidth - width - rem));
  place.value = { top: `${String(rect.bottom + 6)}px`, left: `${String(left)}px` };
}

async function open(from: HTMLElement | null): Promise<void> {
  anchor = from;
  error.value = null;
  position();
  shown.value = true;
  document.addEventListener("pointerdown", onOutside, true);
  try {
    curl.value = await inputs.curl(props.editorKey);
    await copy();
  } catch (cause) {
    curl.value = null;
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
  await nextTick();
  box.value?.focus();
}

async function copy(): Promise<void> {
  if (!curl.value) return;
  try {
    await navigator.clipboard.writeText(curl.value.command);
    toasts.show("✓ Requête copiée en cURL.");
  } catch {
    toasts.show("Copie impossible : sélectionnez la commande, puis Ctrl+C.");
  }
}

function close(restore = true): void {
  shown.value = false;
  document.removeEventListener("pointerdown", onOutside, true);
  if (restore) void nextTick(() => anchor?.focus());
}

/** Un clic ailleurs, ou le focus qui s'en va, la ferme. */
function onOutside(event: PointerEvent): void {
  if (!(event.target instanceof Node) || !box.value?.contains(event.target)) close(false);
}

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && !box.value?.contains(next)) close(false);
}

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onOutside, true);
});

defineExpose({ open });
</script>

<template>
  <div
    v-if="shown"
    ref="box"
    class="curl"
    :style="place"
    role="dialog"
    aria-label="Copier en cURL"
    tabindex="-1"
    @keydown.escape.stop.prevent="close()"
    @focusout="onFocusOut"
  >
    <div class="curl__head">
      <span class="curl__title">Copier en cURL</span>
      <span v-if="curl" class="curl__env">variables de {{ curl.environment }}</span>
    </div>
    <p v-if="error" class="curl__error" role="alert">{{ error }}</p>
    <pre
      v-else
      class="curl__command"
      role="region"
      tabindex="0"
      aria-label="Commande cURL"
    ><template v-for="(part, i) in parts" :key="i"><b v-if="part.variable" class="curl__variable">{{ part.text }}</b><template v-else>{{ part.text }}</template></template></pre>
    <div class="curl__foot">
      <p class="curl__note">
        <template v-if="variables.length === 1 && variables[0] === '$TOKEN'">
          Le jeton est remplacé par $TOKEN : aucun secret ne quitte Arnod.
        </template>
        <template v-else-if="variables.length > 0">
          Secrets remplacés par {{ variables.join(", ") }} : aucun secret ne quitte Arnod.
        </template>
        <template v-else>Variables résolues, aucun secret dans la commande.</template>
      </p>
      <BaseButton :disabled="curl === null" @click="copy">Copier</BaseButton>
    </div>
  </div>
</template>

<style scoped>
.curl {
  position: fixed;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: min(30rem, calc(100vw - 2rem));
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-popover);
}

.curl:focus {
  outline: none;
}

.curl__head,
.curl__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.625rem 0.875rem;
}

.curl__head {
  border-bottom: 1px solid var(--color-border);
}

.curl__foot {
  flex-wrap: nowrap;
  border-top: 1px solid var(--color-border);
}

.curl__title {
  font-size: var(--text-body);
  font-weight: 600;
}

.curl__env,
.curl__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.curl__command {
  margin: 0;
  padding: 0.75rem 0.875rem;
  max-height: 16rem;
  overflow: auto;
  font: var(--text-body) / 1.6 var(--font-mono);
  white-space: pre;
  user-select: text;
}

.curl__variable {
  font-weight: 600;
  color: var(--color-link);
}

.curl__error {
  margin: 0;
  padding: 0.75rem 0.875rem;
  font-size: var(--text-body);
  color: var(--color-danger);
}
</style>
