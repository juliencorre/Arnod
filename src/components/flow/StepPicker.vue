<script setup lang="ts">
/**
 * Choix de la nature d'une étape (4.3-e « + Étape ▾ », 4.3-b bis « + » d'un lien) : un champ de
 * recherche et la liste des natures groupées. Motif combobox : le champ garde le focus, ↑ ↓
 * choisissent, Entrée prend la nature choisie, Échap ferme.
 *
 * V6 lot A (4.4-b) : avec `project`, les natures du catalogue suivent : celles du projet, puis
 * « À ajouter depuis le catalogue » (les choisir les ajoute au projet) ; un bandeau annonce les
 * nouveautés et mises à jour. Une nature dont le moteur n'est pas encore livré est « à venir ».
 *
 * Il s'ouvre sous l'élément qui le contient, en position fixe, comme un menu : la colonne des étapes
 * et le schéma, qui défilent, ne le rognent pas.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";

import { placeBelow, type Point } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import {
  familyColor,
  PALETTE,
  paletteFamily,
  paletteHint,
  paletteLabel,
  type PaletteEntry,
} from "@/lib/flow";
import { vTitleIfCut } from "@/lib/truncate";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import type { StepNature } from "@/types/ipc";

const props = defineProps<{ label?: string; project?: string | null }>();
const emit = defineEmits<{ pick: [kind: PaletteEntry]; close: [] }>();

const steps = useStepsStore();
const navigation = useNavigationStore();
const toasts = useToastStore();
const guard = useGuard();

/** Option de la liste : une nature de la palette, ou une nature du catalogue (`catalog:<id>`). */
type Option = PaletteEntry | `catalog:${string}`;

const catalogNatures = computed<StepNature[]>(() => {
  const project = props.project ?? null;
  if (project === null) return [];
  return (steps.viewOf(project)?.natures ?? []).filter((n) => n.origin === "catalog");
});
const banner = computed(() => {
  const natures = catalogNatures.value;
  const news = natures.filter((n) => n.new).length;
  const updates = (steps.viewOf(props.project ?? null)?.natures ?? []).filter(
    (n) => n.update,
  ).length;
  if (news + updates === 0) return null;
  const parts: string[] = [];
  if (news > 0) parts.push(`${news} nouvelle${news > 1 ? "s" : ""} nature${news > 1 ? "s" : ""}`);
  if (updates > 0) parts.push(`${updates} mise${updates > 1 ? "s" : ""} à jour`);
  return parts.join(" · ");
});

function catalogNature(option: Option): StepNature | null {
  if (!option.startsWith("catalog:")) return null;
  const id = option.slice("catalog:".length);
  return catalogNatures.value.find((n) => n.id === id) ?? null;
}

function optionLabel(option: Option): string {
  return catalogNature(option)?.name ?? paletteLabel(option as PaletteEntry);
}

function optionHint(option: Option): string {
  const nature = catalogNature(option);
  if (!nature) return paletteHint(option as PaletteEntry);
  return nature.runnable ? nature.title : `${nature.title} · à venir`;
}

function optionFamily(option: Option): string {
  return catalogNature(option)?.family ?? paletteFamily(option as PaletteEntry);
}

function optionBadge(option: Option): string | null {
  const nature = catalogNature(option);
  if (!nature) return null;
  if (nature.update) return "Mise à jour";
  return nature.new ? "Nouveau" : null;
}

/** Prend l'option : une nature de la palette s'insère ; une du catalogue s'ajoute au projet. */
function choose(option: Option): void {
  const nature = catalogNature(option);
  if (!nature) {
    emit("pick", option as PaletteEntry);
    return;
  }
  const project = props.project ?? null;
  if (project === null) return;
  if (nature.inProject) {
    // V6 lot B2 : une nature du projet dont le moteur est livré s'insère comme les autres.
    if (nature.runnable) {
      emit("pick", `nature:${nature.id}`);
      return;
    }
    toasts.show(`Les étapes ${nature.name} arrivent avec une prochaine version d'Arnod.`);
    emit("close");
    return;
  }
  emit("close");
  guard(async () => {
    await steps.pin(project, nature.id, nature.version);
    toasts.show(`${nature.name} ${nature.version} ajoutée au projet.`, {
      action: { label: "Annuler", run: () => steps.pin(project, nature.id, null) },
    });
  });
}

function openCatalog(): void {
  emit("close");
  navigation.showSteps(props.project ?? null);
}

const id = useId();
const input = ref<HTMLInputElement | null>(null);
const query = ref("");
const active = ref(0);

/** Texte sans casse ni accents, pour la recherche. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const groups = computed(() => {
  const wanted = plain(query.value.trim());
  const all: { title: string; kinds: Option[] }[] = [
    ...PALETTE,
    {
      title: "Dans le projet · catalogue",
      kinds: catalogNatures.value.filter((n) => n.inProject).map((n): Option => `catalog:${n.id}`),
    },
    {
      title: "À ajouter depuis le catalogue",
      kinds: catalogNatures.value.filter((n) => !n.inProject).map((n): Option => `catalog:${n.id}`),
    },
  ];
  return all
    .map((group) => ({
      title: group.title,
      kinds: group.kinds.filter(
        (kind) =>
          wanted === "" ||
          plain(optionLabel(kind)).includes(wanted) ||
          plain(optionHint(kind)).includes(wanted),
      ),
    }))
    .filter((group) => group.kinds.length > 0);
});
const options = computed(() => groups.value.flatMap((g) => g.kinds));
const activeId = computed(() => {
  const kind = options.value[active.value];
  return kind === undefined ? undefined : optionId(kind);
});

function optionId(kind: Option): string {
  return `${id}-${kind.replace(":", "-")}`;
}

function onKeydown(event: KeyboardEvent): void {
  const count = options.value.length;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    active.value = count === 0 ? 0 : (active.value + 1) % count;
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    active.value = count === 0 ? 0 : (active.value - 1 + count) % count;
  } else if (event.key === "Enter") {
    event.preventDefault();
    const kind = options.value[active.value];
    if (kind) choose(kind);
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    emit("close");
  }
}

function onInput(): void {
  active.value = 0;
}

const root = useTemplateRef<HTMLElement>("root");
const place = ref<Point | null>(null);

function settle(): void {
  const picker = root.value;
  const anchor = picker?.parentElement?.getBoundingClientRect();
  if (!picker || !anchor) return;
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const size = { width: picker.offsetWidth, height: picker.offsetHeight };
  place.value = placeBelow(anchor, size, { width, height }, "start");
}
// La liste raccourcit pendant la recherche, s'allonge quand le catalogue arrive.
watch(groups, settle, { flush: "post" });

onMounted(() => {
  settle();
  document.addEventListener("scroll", settle, true);
  window.addEventListener("resize", settle);
  // Le curseur, une fois le choix à sa place : la page ne défile pas pour le montrer.
  void nextTick(() => input.value?.focus({ preventScroll: true }));
  if (props.project) steps.loadFor(props.project).catch(() => undefined);
});
onBeforeUnmount(() => {
  document.removeEventListener("scroll", settle, true);
  window.removeEventListener("resize", settle);
});
</script>

<template>
  <div
    ref="root"
    class="picker"
    role="dialog"
    :aria-label="label ?? 'Ajouter une étape'"
    :style="place ? { top: `${place.top}px`, left: `${place.left}px` } : undefined"
  >
    <label :for="`${id}-input`" class="visually-hidden">Nature de l'étape</label>
    <input
      :id="`${id}-input`"
      ref="input"
      v-model="query"
      class="picker__input"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded="true"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="activeId"
      placeholder="Rechercher une nature d'étape…"
      @keydown="onKeydown"
      @input="onInput"
      @blur="emit('close')"
    />
    <p v-if="banner" class="picker__banner">
      <span>Catalogue mis à jour · {{ banner }}</span>
      <button type="button" class="picker__link" @mousedown.prevent="openCatalog()">
        Voir le catalogue
      </button>
    </p>
    <div :id="`${id}-list`" class="picker__list" role="listbox" aria-label="Natures d'étape">
      <div v-for="group in groups" :key="group.title" role="group" :aria-label="group.title">
        <p class="picker__group" aria-hidden="true">{{ group.title }}</p>
        <div
          v-for="kind in group.kinds"
          :id="optionId(kind)"
          :key="kind"
          class="picker__option"
          role="option"
          :aria-selected="options[active] === kind"
          @mousedown.prevent="choose(kind)"
          @mouseenter="active = options.indexOf(kind)"
        >
          <span
            class="picker__dot"
            aria-hidden="true"
            :style="{ background: familyColor(optionFamily(kind)) }"
          />
          <span class="picker__kind">{{ optionLabel(kind) }}</span>
          <span v-title-if-cut class="picker__hint">{{ optionHint(kind) }}</span>
          <span v-if="optionBadge(kind)" class="picker__badge">{{ optionBadge(kind) }}</span>
          <span v-if="options[active] === kind" class="picker__enter" aria-hidden="true"
            >Entrée</span
          >
        </div>
      </div>
      <p v-if="options.length === 0" class="picker__empty">Aucune nature ne correspond.</p>
    </div>
    <p v-if="project" class="picker__foot">
      <button type="button" class="picker__link" @mousedown.prevent="openCatalog()">
        Parcourir le catalogue…
      </button>
    </p>
  </div>
</template>

<style scoped>
.picker {
  position: fixed;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: 24rem;
  max-width: calc(100vw - 2rem);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
}

.picker__input {
  min-height: var(--control-lg);
  margin: 0.5rem;
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-bg);
}

.picker__input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.picker__list {
  overflow-y: auto;
  max-height: 20rem;
  padding: 0 0.25rem 0.5rem;
}

.picker__group {
  margin: 0.5rem 0.5rem 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.picker__option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-sm);
  padding: 0 0.5rem;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.picker__option[aria-selected="true"] {
  background: var(--color-accent-soft);
}

.picker__dot {
  flex: none;
  width: 0.4375rem;
  height: 0.4375rem;
  border-radius: var(--radius-sm);
}

.picker__kind {
  flex: none;
  min-width: 5.75rem;
  font-weight: 600;
}

.picker__hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.picker__enter {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.picker__banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem 0.5rem;
  margin: 0 0.5rem 0.25rem;
  padding: 0.375rem 0.5rem;
  border-radius: var(--radius-md);
  font-size: var(--text-small);
  background: var(--color-accent-soft);
}

.picker__link {
  min-height: 1.5rem;
  padding: 0 0.25rem;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.picker__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.picker__badge {
  flex: none;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-chip);
}

.picker__foot {
  margin: 0;
  padding: 0.25rem 0.5rem 0.5rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
}

.picker__empty {
  margin: 0.5rem;
  color: var(--color-muted);
}
</style>
