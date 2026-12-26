<script setup lang="ts">
/**
 * Section « Produits et versions » d'un projet dans la barre latérale (6.1, V7 lot A) : chaque
 * produit, déplié sur ses versions métier dans l'ordre de la liste (état en texte). Un clic ouvre
 * le produit (6.1-a) ou la version (6.1-b) ; « + » nomme un nouveau produit sur place (PV1).
 * Dépliable comme toutes les sections (1.2-h) ; elle s'affiche dès le premier produit, ou depuis
 * « Plus ».
 */
import { computed, nextTick, onMounted, ref, useId, useTemplateRef } from "vue";

import SectionHeading from "@/components/ui/SectionHeading.vue";
import { useGuard } from "@/composables/useGuard";
import { STATE_LABELS } from "@/lib/recette";
import { useRecetteStore } from "@/stores/recette";

const props = defineProps<{ projectId: string; projectName: string }>();

const recette = useRecetteStore();
const guard = useGuard();
const inputId = useId();
const expanded = ref(true);
/** Produits repliés (les autres montrent leurs versions). */
const folded = ref<Set<string>>(new Set());
const list = computed(() => recette.products(props.projectId));
const error = computed(() => recette.lists[props.projectId]?.error ?? null);

onMounted(() => {
  if (!(props.projectId in recette.lists)) guard(() => recette.load(props.projectId));
});

// --- Nouveau produit, nommé sur place (PV1) ---------------------------------------------

const creating = ref(false);
const name = ref("");
const input = useTemplateRef<HTMLInputElement>("input");

async function startCreate(): Promise<void> {
  expanded.value = true;
  creating.value = true;
  name.value = "";
  await nextTick();
  input.value?.focus();
}

/**
 * Entrée, ou sortie du champ. Entrée et Échap retirent le champ, et le navigateur lui envoie alors
 * `blur` : la création est déjà décidée, il n'y a plus rien à faire (CG8).
 */
function commit(): void {
  if (!creating.value) return;
  const value = name.value.trim();
  creating.value = false;
  if (value === "") return;
  guard(() => recette.createProduct(props.projectId, value));
}

function toggle(id: string): void {
  const next = new Set(folded.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  folded.value = next;
}

defineExpose({ startCreate });
</script>

<template>
  <section
    class="products"
    :class="{ 'band--open': expanded }"
    :aria-label="`Produits et versions de ${projectName}`"
  >
    <SectionHeading
      icon="products"
      title="Produits et versions"
      :count="list.length"
      :expanded="expanded"
      @toggle="expanded = !expanded"
    >
      <button
        type="button"
        class="products__tool"
        :aria-label="`Nouveau produit dans ${projectName}`"
        :title="`Nouveau produit dans ${projectName}`"
        @click="startCreate"
      >
        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 2.5v7M2.5 6h7" />
        </svg>
      </button>
    </SectionHeading>
    <ul v-if="expanded" class="products__list">
      <li v-if="error" class="products__error" role="alert">{{ error }}</li>
      <template v-for="p in list" :key="p.id">
        <li class="products__item">
          <button
            type="button"
            class="products__chevron"
            :aria-expanded="!folded.has(p.id)"
            :aria-label="`${folded.has(p.id) ? 'Déplier' : 'Replier'} ${p.name}`"
            @click="toggle(p.id)"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path :d="folded.has(p.id) ? 'M3.5 2 6.5 5 3.5 8' : 'M2 3.5 5 6.5 8 3.5'" />
            </svg>
          </button>
          <button
            type="button"
            class="products__row products__row--product"
            @click="guard(() => recette.open(projectId, p.id, null, true))"
            @dblclick="guard(() => recette.open(projectId, p.id))"
          >
            <span class="products__name">{{ p.name }}</span>
            <span class="products__count">{{ p.versions.length }}</span>
          </button>
        </li>
        <template v-if="!folded.has(p.id)">
          <li v-for="v in p.versions" :key="v.id">
            <button
              type="button"
              class="products__row products__row--version"
              :aria-label="`${p.name} ${v.number}, ${STATE_LABELS[v.state]}`"
              @click="guard(() => recette.open(projectId, p.id, v.id, true))"
              @dblclick="guard(() => recette.open(projectId, p.id, v.id))"
            >
              <span class="products__name">{{ v.number }}</span>
              <span class="products__state" :class="`products__state--${v.state}`">
                {{ STATE_LABELS[v.state] }}
              </span>
            </button>
          </li>
        </template>
      </template>
      <li v-if="creating" class="products__new">
        <label :for="inputId" class="visually-hidden">Nom du produit</label>
        <input
          :id="inputId"
          ref="input"
          v-model="name"
          type="text"
          placeholder="Nom du produit, Entrée pour créer"
          autocomplete="off"
          @keydown.enter.prevent="commit"
          @keydown.esc.prevent="creating = false"
          @blur="commit"
        />
      </li>
      <li v-else-if="list.length === 0 && !error">
        <button type="button" class="products__add" @click="startCreate">+ Nouveau produit</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.products__tool {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.products__tool path,
.products__chevron path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.products__tool:hover,
.products__chevron:hover {
  background: var(--tree-hover);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.products__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.products__list::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.products__item {
  position: relative;
}

.products__chevron {
  position: absolute;
  top: 0.125rem;
  left: calc(var(--tree-pad) + var(--tree-indent) * 2);
  z-index: 1;
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  margin-left: calc((var(--tree-lead) - 1.5rem) / 2);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.products__row,
.products__add {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: 1.75rem;
  padding: 0 var(--tree-pad) 0
    calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.products__row--version {
  padding-left: calc(var(--tree-pad) + var(--tree-indent) * 3 + var(--tree-lead) + var(--tree-gap));
}

.products__add {
  color: var(--color-link);
}

.products__row:hover,
.products__add:hover {
  background: var(--tree-hover);
}

.products__row:focus-visible,
.products__add:focus-visible,
.products__tool:focus-visible,
.products__chevron:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.products__name {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.products__count,
.products__state {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.products__state--delivered {
  color: var(--color-success);
}

.products__new {
  padding: 0 var(--tree-pad) 0
    calc(var(--tree-pad) + var(--tree-indent) * 2 + var(--tree-lead) + var(--tree-gap));
}

.products__new input {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-sm);
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.products__new input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.products__error {
  padding: 0.25rem var(--tree-pad) 0.25rem calc(var(--tree-pad) + var(--tree-indent) * 2);
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
