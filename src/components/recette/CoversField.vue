<script setup lang="ts">
/**
 * « Couvre » d'un test (V7 lot B2, 6.2-c, EX3) : les exigences qu'il vérifie, entières ou critère
 * par critère ; « + Exigence » cherche par identifiant ou intitulé parmi les exigences en vigueur
 * dans la version métier du test (le cœur les choisit), « + Créer une exigence « … » » ouvre la
 * fiche, le lien suit la création. Motif combobox : ↑ ↓, Entrée, Échap.
 *
 * « Couvrir une exigence… » du menu ⋯ d'un test ouvre sa page sur cette recherche
 * (docs/plan-glisser-partout.md, GP8) : l'équivalent, sans glisser, d'un test déposé sur une exigence.
 *
 * Un projet qui n'a pas d'exigence n'en montre rien : le champ paraît avec la section
 * « Exigences » (première exigence, ou « Plus ▸ Afficher »), ou si le test porte déjà un lien
 * (docs/plan-creer-en-glissant.md, CG10).
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import { useGuard } from "@/composables/useGuard";
import { usePlacement } from "@/composables/usePlacement";
import { useRequirementsStore } from "@/stores/requirements";
import { useTemplatesStore } from "@/stores/templates";

const props = defineProps<{ projectId: string; test: string }>();

const requirements = useRequirementsStore();
const templates = useTemplatesStore();
const guard = useGuard();
const uid = useId();

watch(
  () => [props.projectId, props.test] as const,
  ([projectId, test]) => {
    guard(() => requirements.loadCover(projectId, test));
    // La barre latérale les lit d'ordinaire ; une fenêtre détachée n'en a pas.
    if (!(projectId in requirements.lists)) guard(() => requirements.load(projectId));
  },
  { immediate: true },
);

const cover = computed(() => requirements.cover(props.projectId, props.test));
const shown = computed(
  () =>
    templates.sectionShown(props.projectId, "requirements") || (cover.value?.links.length ?? 0) > 0,
);
const searching = ref(false);
const text = ref("");
const active = ref(0);
const input = useTemplateRef<HTMLInputElement>("input");
const popover = useTemplateRef<HTMLElement>("popover");
const { style, place, reset } = usePlacement(
  () => input.value,
  () => popover.value,
);

function plain(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

interface Option {
  key: string;
  id: string;
  criterion: string | null;
  label: string;
  detail: string;
}

/** Propositions filtrées sur le texte : l'exigence, puis chacun de ses critères. */
const options = computed<Option[]>(() => {
  const q = plain(text.value.trim());
  const out: Option[] = [];
  for (const c of cover.value?.candidates ?? []) {
    const matches = (s: string) => q === "" || plain(s).includes(q);
    const whole = matches(c.id) || matches(c.title);
    if (whole)
      out.push({ key: c.id, id: c.id, criterion: null, label: c.title, detail: `${c.since} →` });
    for (const k of c.criteria) {
      if (whole || matches(k.text)) {
        out.push({
          key: `${c.id}#${k.id}`,
          id: c.id,
          criterion: k.id,
          label: k.text,
          detail: k.id,
        });
      }
    }
  }
  return out.slice(0, 12);
});

const createLabel = computed(() => {
  const t = text.value.trim();
  return t === "" ? "+ Créer une exigence" : `+ Créer une exigence « ${t}… »`;
});

async function start(): Promise<void> {
  searching.value = true;
  text.value = "";
  active.value = 0;
  await nextTick();
  input.value?.focus();
}

// Demandée d'un menu ⋯, la recherche s'ouvre une fois les propositions lues.
watch(
  () => requirements.covering !== null && cover.value !== null && shown.value,
  (ready) => {
    if (ready && requirements.takeCovering(props.projectId, props.test)) void start();
  },
  { immediate: true },
);

function stop(): void {
  searching.value = false;
}

function choose(option: Option): void {
  searching.value = false;
  guard(() =>
    requirements.link(
      props.projectId,
      props.test,
      option.id,
      option.criterion === null ? [] : [option.criterion],
    ),
  );
}

function create(): void {
  searching.value = false;
  guard(() => requirements.newForTest(props.projectId, props.test));
}

function remove(id: string): void {
  guard(() => requirements.unlink(props.projectId, props.test, id));
}

function open(id: string): void {
  guard(() => requirements.openRequirement(props.projectId, id));
}

function onKey(event: KeyboardEvent): void {
  const last = options.value.length; // l'option « Créer » est la dernière
  if (event.key === "ArrowDown") {
    active.value = active.value >= last ? 0 : active.value + 1;
  } else if (event.key === "ArrowUp") {
    active.value = active.value <= 0 ? last : active.value - 1;
  } else if (event.key === "Enter") {
    const option = options.value[active.value];
    if (option) choose(option);
    else create();
  } else if (event.key === "Escape") {
    stop();
  } else {
    return;
  }
  event.preventDefault();
}

watch([searching, options], () => {
  if (searching.value) void nextTick(place);
  else reset();
});
watch(text, () => {
  active.value = 0;
});

/** Pourquoi rien n'est proposé : seules les exigences en vigueur dans la version du test le sont. */
const none = computed(() => {
  if (options.value.length > 0) return "";
  const c = cover.value;
  const which =
    c?.product && c.versionNumber
      ? `de ${c.product} en vigueur en ${c.versionNumber} (version métier du test)`
      : "en vigueur";
  return `Aucune exigence ${which}${text.value.trim() === "" ? "" : " ne correspond"}.`;
});

function chip(criteria: string[]): string {
  return criteria.length === 0 ? "" : ` · ${criteria.join(", ")}`;
}
</script>

<template>
  <div v-if="shown" class="covers">
    <span :id="`${uid}-label`" class="field-label">Couvre</span>
    <ul class="covers__chips" :aria-labelledby="`${uid}-label`">
      <li
        v-for="l in cover?.links ?? []"
        :key="l.id"
        class="covers__chip"
        :class="{ 'covers__chip--ended': l.ended || l.title === null }"
        :title="
          l.title === null
            ? `${l.id} n'existe plus`
            : l.ended
              ? `${l.title} · terminée : à mettre à jour ou à retirer`
              : l.title
        "
      >
        <button type="button" class="covers__open" @click="open(l.id)">
          {{ l.id }}{{ chip(l.criteria) }}
        </button>
        <button
          type="button"
          class="covers__remove"
          :aria-label="`Ne plus couvrir ${l.id}`"
          @click="remove(l.id)"
        >
          ×
        </button>
      </li>
    </ul>
    <button v-if="!searching" type="button" class="covers__add" @click="start">+ Exigence</button>
    <div v-else class="covers__search">
      <input
        ref="input"
        v-model="text"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="true"
        :aria-controls="`${uid}-list`"
        :aria-activedescendant="`${uid}-opt-${active}`"
        aria-label="Chercher une exigence par identifiant ou intitulé"
        placeholder="Identifiant ou intitulé"
        autocomplete="off"
        @keydown="onKey"
        @blur="stop"
      />
      <div ref="popover" class="covers__pop" :style="style">
        <ul :id="`${uid}-list`" role="listbox" class="covers__list" aria-label="Exigences">
          <li
            v-for="(o, i) in options"
            :id="`${uid}-opt-${i}`"
            :key="o.key"
            role="option"
            class="covers__option"
            :class="{ 'covers__option--criterion': o.criterion !== null }"
            :aria-selected="active === i"
            @mousedown.prevent="choose(o)"
          >
            <span class="covers__mono">{{ o.criterion === null ? o.id : o.criterion }}</span>
            <span class="covers__text">{{ o.label }}</span>
            <span v-if="o.criterion === null" class="covers__mono covers__muted">{{
              o.detail
            }}</span>
          </li>
          <li
            :id="`${uid}-opt-${options.length}`"
            role="option"
            class="covers__option covers__create"
            :aria-selected="active === options.length"
            @mousedown.prevent="create"
          >
            {{ createLabel }}
          </li>
        </ul>
        <p class="covers__note" role="status">{{ none }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.covers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.covers__chips {
  display: contents;
  margin: 0;
  padding: 0;
  list-style: none;
}

.covers__chip {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background-color: var(--color-surface);
}

.covers__chip--ended .covers__open {
  color: var(--color-muted);
  text-decoration: line-through;
}

.covers__open,
.covers__remove,
.covers__add {
  min-height: var(--control-xs);
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.covers__open {
  padding: 0 0.25rem 0 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-text);
}

.covers__remove {
  min-width: 1.5rem;
  padding: 0;
  color: var(--color-muted);
}

.covers__add {
  padding: 0 0.25rem;
  font-size: var(--text-small);
  color: var(--color-link);
}

.covers__open:focus-visible,
.covers__remove:focus-visible,
.covers__add:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.covers__search input {
  width: 16rem;
}

.covers__pop {
  position: fixed;
  z-index: 20;
  width: 28rem;
  max-width: 90vw;
  padding: 0.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
}

.covers__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.covers__option {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  min-height: 1.75rem;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.covers__option--criterion {
  padding-left: 1.75rem;
}

.covers__option[aria-selected="true"] {
  background-color: var(--color-accent-soft);
}

.covers__text {
  flex: 1;
}

.covers__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.covers__muted,
.covers__note {
  color: var(--color-muted);
}

.covers__create {
  color: var(--color-link);
}

.covers__note {
  margin: 0;
  font-size: var(--text-small);
}

.covers__note:not(:empty) {
  padding: 0.25rem 0.5rem;
}
</style>
