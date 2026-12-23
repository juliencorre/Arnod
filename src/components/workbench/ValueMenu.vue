<script setup lang="ts">
/**
 * Ce qu'une valeur reçue peut devenir (docs/plan-test-une-page.md, PT10 ; 4.2-b bis), ouvert par un
 * clic sur elle : une assertion d'égalité, tirée par le cœur ; une variable, sous un nom proposé et
 * modifiable ; dans un test, cette variable prête à coller dans une étape qui suit.
 */
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
} from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { type Box, placeBelow, placeBeside, type Point } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { operatorLabel } from "@/lib/assertions";
import { type ReceivedValue, VALUE_STEPS } from "@/lib/valueDrag";
import { useResponseStore } from "@/stores/response";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FilterMatch } from "@/types/ipc";

const props = defineProps<{
  value: ReceivedValue;
  /** Place de la valeur à l'écran. */
  anchor: Box;
}>();
/** `back` : le focus revient d'où il vient ; sinon il est déjà ailleurs. */
const emit = defineEmits<{ close: [back: boolean] }>();

const store = useResponseStore();
const workbench = useWorkbenchStore();
const steps = inject(VALUE_STEPS, null);
const guard = useGuard();
const nameId = useId();
const stepsId = useId();
const root = useTemplateRef<HTMLElement>("root");

const match = ref<FilterMatch | null>(null);
const name = ref("");
const usable = computed(() => props.value.source !== null && match.value?.assertion != null);
const following = computed(() => (usable.value ? (steps?.after(props.value.editorKey) ?? []) : []));

/** « égal à « cus_31 » » : l'assertion que « + Assertion » ajoutera. */
const assertion = computed(() => {
  const found = match.value?.assertion;
  if (!found) return "";
  const value = found.value === null ? "" : ` « ${String(found.value)} »`;
  return `${operatorLabel(found.operator)}${value}`;
});

// --- Place : à droite de la valeur, sinon dessous --------------------------------------------

const point = ref<Point>({ top: 0, left: 0 });

function place(): void {
  if (!root.value) return;
  const { offsetWidth: width, offsetHeight: height } = root.value;
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const beside = placeBeside(props.anchor, { width, height }, viewport, "end");
  point.value =
    beside.left >= props.anchor.right
      ? beside
      : placeBelow(props.anchor, { width, height }, viewport, "start");
}

/** Ce qui défile emporte la valeur : la proposition se ferme. */
function onScroll(event: Event): void {
  if (!(event.target instanceof Node && root.value?.contains(event.target))) emit("close", false);
}

onMounted(async () => {
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", onScroll);
  place();
  match.value = await props.value.match().catch(() => null);
  const { editorKey, source } = props.value;
  name.value = source === null ? "" : (workbench.extractionName(editorKey, source) ?? "");
  await nextTick();
  place();
  const first = root.value?.querySelector<HTMLElement>("button:not(:disabled)") ?? root.value;
  first?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
  document.removeEventListener("scroll", onScroll, true);
  window.removeEventListener("resize", onScroll);
});

/** La proposition se ferme quand le focus la quitte. */
function onFocusOut(event: FocusEvent): void {
  if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget)) return;
  emit("close", false);
}

// --- Choix -----------------------------------------------------------------------------------

function assert(): void {
  emit("close", true);
  if (match.value) store.addAssertion(props.value.editorKey, match.value);
}

function extract(): void {
  emit("close", true);
  const { editorKey, source } = props.value;
  if (source !== null) store.addExtraction(editorKey, source, name.value);
}

/** L'étape s'ouvre et prend le focus. */
function useIn(step: string): void {
  emit("close", false);
  guard(() => steps?.use(props.value, step, name.value));
}
</script>

<template>
  <div
    ref="root"
    class="value-menu"
    role="dialog"
    aria-label="Valeur reçue"
    tabindex="-1"
    :style="{ left: `${point.left}px`, top: `${point.top}px` }"
    @keydown.esc.stop="emit('close', true)"
    @focusout="onFocusOut"
  >
    <button
      type="button"
      class="value-menu__item"
      :disabled="!usable"
      :title="
        value.source === null
          ? 'Ce chemin ne s\'écrit pas en notation pointée : il ne peut pas devenir une assertion.'
          : undefined
      "
      @click="assert"
    >
      + Assertion <span v-if="assertion" class="value-menu__detail">{{ assertion }}</span>
    </button>
    <form class="value-menu__part" @submit.prevent="extract">
      <label :for="nameId" class="value-menu__label">Extraire dans une variable</label>
      <span class="value-menu__row">
        <input
          :id="nameId"
          v-model="name"
          class="value-menu__name"
          autocomplete="off"
          spellcheck="false"
          :disabled="!usable"
        />
        <BaseButton type="submit" :disabled="!usable || name.trim() === ''">Extraire</BaseButton>
      </span>
    </form>
    <div v-if="following.length > 0" class="value-menu__part">
      <h3 :id="stepsId" class="value-menu__label">Utiliser dans</h3>
      <ul class="value-menu__steps" :aria-labelledby="stepsId">
        <li v-for="step in following" :key="step.id">
          <button type="button" class="value-menu__item" @click="useIn(step.id)">
            <span class="value-menu__detail">{{ step.number }}</span> {{ step.name }}
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
/* Position fixe : jamais rognée par la réponse qui défile. */
.value-menu {
  position: fixed;
  z-index: 20;
  box-sizing: border-box;
  width: 19rem;
  max-width: calc(100vw - 1rem);
  padding: 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  font-size: var(--text-body);
  color: var(--color-text);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
  outline: none;
}

.value-menu__item {
  display: block;
  width: 100%;
  min-height: var(--control-sm);
  padding: 0.25rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  overflow-wrap: anywhere;
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
}

.value-menu__item:hover:not(:disabled) {
  background-color: var(--color-accent-soft);
}

.value-menu__item:disabled {
  color: var(--color-subtle);
  cursor: not-allowed;
}

.value-menu__item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.value-menu__detail {
  color: var(--color-muted);
}

.value-menu__part {
  margin-top: 0.375rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--color-border);
}

.value-menu__label {
  display: block;
  margin: 0;
  padding: 0 0.625rem 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.value-menu__row {
  display: flex;
  gap: 0.375rem;
  padding: 0 0.625rem 0.25rem;
}

.value-menu__name {
  flex: 1;
  min-width: 0;
  font-family: var(--font-mono);
}

/* Un test long défile dans la proposition. */
.value-menu__steps {
  max-height: 14rem;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}
</style>
