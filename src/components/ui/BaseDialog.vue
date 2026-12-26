<script setup lang="ts">
/**
 * Fenêtre modale sur l'élément `<dialog>` natif : focus piégé, fermeture par
 * Échap ou clic sur le fond. Le parent garde la main sur `open` : Échap et le
 * clic sur le fond émettent `close` sans fermer d'eux-mêmes. `wide` : une fenêtre
 * plus large, pour un contenu en deux colonnes (liste et formulaire). `closable` : un bouton
 * ✕ « Fermer » dans l'en-tête, pour une fenêtre sans bouton de fin (préférences, ER4).
 */
import { onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from "vue";

const props = defineProps<{
  open: boolean;
  title: string;
  description?: string;
  wide?: boolean;
  closable?: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const body = useTemplateRef<HTMLElement>("body");
const titleId = useId();
const descriptionId = useId();

/** Élément qui avait le focus à l'ouverture : il le retrouve à la fermeture (AC2). */
let returnFocus: HTMLElement | null = null;

/**
 * Rend le focus au déclencheur s'il est encore là et que le focus est resté dans la fenêtre ou
 * retombé sur `body` : un parent qui retire la fenêtre (`v-if`) ne le laisse pas perdu.
 */
function restoreFocus(): void {
  const target = returnFocus;
  returnFocus = null;
  if (!target?.isConnected) return;
  const active = document.activeElement;
  if (active === null || active === document.body || dialog.value?.contains(active) === true) {
    target.focus();
  }
}

/** Pose le curseur sur le premier champ du contenu, s'il en a un. */
function focusFirst(): void {
  body.value
    ?.querySelector<HTMLElement>(
      ':is(input, select, textarea, button, a[href], [tabindex="0"]):not(:disabled)',
    )
    ?.focus();
}

function sync(open: boolean): void {
  const element = dialog.value;
  if (!element) return;
  if (open && !element.open) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    // Un contenu qui défile est une cible du clavier : Chromium la prend avant ses champs.
    if (document.activeElement === body.value) focusFirst();
  }
  if (!open && element.open) {
    element.close();
    restoreFocus();
  }
}

// Une fois le contenu affiché : le navigateur pose le curseur sur le premier champ, pas sur
// « Annuler », seul présent avant.
watch(() => props.open, sync, { flush: "post" });
onMounted(() => {
  sync(props.open);
});
onBeforeUnmount(() => {
  if (dialog.value?.open === true) dialog.value.close();
  restoreFocus();
});

defineExpose({ focusFirst });

function onClick(event: MouseEvent): void {
  // Le panneau couvre tout le contenu : un clic sur le `<dialog>` lui-même vise le fond.
  if (event.target === dialog.value) emit("close");
}
</script>

<template>
  <dialog
    ref="dialog"
    class="dialog"
    :class="{ 'dialog--wide': wide }"
    :aria-labelledby="titleId"
    :aria-describedby="description ? descriptionId : undefined"
    @cancel.prevent="emit('close')"
    @click="onClick"
  >
    <div class="dialog__panel">
      <div v-if="closable" class="dialog__head">
        <h2 :id="titleId" class="dialog__title">{{ title }}</h2>
        <button type="button" class="dialog__close" aria-label="Fermer" @click="emit('close')">
          ✕
        </button>
      </div>
      <h2 v-else :id="titleId" class="dialog__title">{{ title }}</h2>
      <p v-if="description" :id="descriptionId" class="dialog__description">
        {{ description }}
      </p>
      <div ref="body" class="dialog__body">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="dialog__footer">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.dialog {
  width: min(36rem, calc(100vw - 2rem));
  max-height: calc(100vh - 4rem);
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  color: var(--color-text);
  background: var(--color-surface);
  box-shadow: var(--shadow-dialog);
}

.dialog--wide {
  width: min(46rem, calc(100vw - 2rem));
}

.dialog::backdrop {
  background: var(--backdrop);
}

@media (prefers-reduced-transparency: no-preference) and (prefers-contrast: no-preference) {
  .dialog::backdrop {
    backdrop-filter: blur(4px);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .dialog[open],
  .dialog[open]::backdrop {
    transition: opacity 140ms var(--ease-out);
  }

  @starting-style {
    .dialog[open],
    .dialog[open]::backdrop {
      opacity: 0;
    }
  }
}

/* Fenêtre basse : le titre et les boutons restent visibles, le corps défile. */
.dialog__panel {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-height: calc(100vh - 4rem);
  padding: 1.5rem;
}

/*
 * Marge rendue par le retrait : les contours de focus ne sont pas rognés, et la barre de défilement
 * se pose dans la marge droite de la fenêtre, jamais sur le contenu.
 */
.dialog__body {
  min-height: 0;
  margin: -0.25rem -1rem -0.25rem -0.25rem;
  padding: 0.25rem 1rem 0.25rem 0.25rem;
  overflow-y: auto;
}

.dialog__body:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.dialog__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

/* ✕ sans bord, cible de 24 × 24 px au moins (consignes de la maquette de référence). */
.dialog__close {
  display: grid;
  place-items: center;
  min-width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-bg);
  font: inherit;
  color: var(--color-muted);
  cursor: pointer;
}

.dialog__close:hover {
  color: var(--color-text);
  background: var(--color-chip);
}

.dialog__close:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.dialog__description {
  margin: -0.5rem 0 0;
  color: var(--color-muted);
}

.dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  align-items: center;
}
</style>
