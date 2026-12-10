<script setup lang="ts">
/**
 * Catalogue des étapes (K1, K2 ; V6 lot A, `docs/plan-v6.md`, 4.4-c et 4.4-d) : les natures
 * de l'index signé, vues depuis le projet courant (dans le projet, mises à jour, nouvelles), la
 * fiche de la nature choisie, « Ajouter au projet », « Mettre à jour » et « Vérifier
 * maintenant ». Le cœur vérifie, épingle et dit ce qui est nouveau ; cette vue filtre et compte.
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import NaturePill from "@/components/steps/NaturePill.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import {
  CATALOG_FILTERS,
  FAMILY_LABELS,
  engineLabel,
  fieldKindLabel,
  inFilter,
  projectsLabel,
  ruleLabel,
  versionLabel,
} from "@/lib/steps";
import type { CatalogFilter } from "@/lib/steps";
import { onTablistKeydown } from "@/lib/tablist";
import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useSyncStore } from "@/stores/sync";
import { useToastStore } from "@/stores/toasts";
import type { StepNature } from "@/types/ipc";

const steps = useStepsStore();
const navigation = useNavigationStore();
const projects = useCatalogStore();
const sync = useSyncStore();
const toasts = useToastStore();
const guard = useGuard();
const ids = { title: useId(), detail: useId(), table: useId() };

/** Projet depuis lequel on regarde : celui qui a ouvert le catalogue, sinon le projet courant. */
const projectId = computed(() => {
  const view = navigation.view;
  return (view.kind === "steps" ? view.projectId : null) ?? sync.projectId;
});
const projectName = computed(
  () => projects.projects.find((p) => p.id === projectId.value)?.name ?? null,
);
const view = computed(() => steps.viewOf(projectId.value));
const natures = computed<StepNature[]>(() => view.value?.natures ?? []);
const filter = ref<CatalogFilter>("all");
const shown = computed(() => natures.value.filter((n) => inFilter(n, filter.value)));
const counts = computed<Record<CatalogFilter, number>>(() => ({
  all: natures.value.length,
  project: natures.value.filter((n) => n.inProject).length,
  updates: natures.value.filter((n) => n.update).length,
  new: natures.value.filter((n) => n.new).length,
}));
const filters = computed(() =>
  CATALOG_FILTERS.filter((f) => projectId.value !== null || f.id === "all" || f.id === "new"),
);

const selectedId = ref<string | null>(null);
const selected = computed(
  () => natures.value.find((n) => n.id === selectedId.value) ?? shown.value[0] ?? natures.value[0],
);
const checking = ref(false);
const source = computed(() => view.value?.source ?? null);
const checkedAt = computed(() => {
  const at = source.value?.checkedAt;
  if (at === null || at === undefined) return null;
  return new Date(at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
});
/** « 1.0.2 · communauté · relue par l'équipe Arnod · 2 400 projets » (4.4-d). */
const meta = computed(() => {
  const n = selected.value;
  if (!n) return "";
  const parts = [n.version, n.publisher];
  if (n.reviewed) parts.push("relue par l'équipe Arnod");
  if (n.projects > 0) parts.push(projectsLabel(n.projects));
  return parts.join(" · ");
});
/** Natures du projet, après l'ajout de la nature choisie (« Une fois ajoutée au projet »). */
const afterAdd = computed(() =>
  natures.value.filter((n) => n.inProject || n.id === selected.value?.id),
);

async function load(): Promise<void> {
  await steps.loadFor(projectId.value);
  await steps.markSeen();
}

onMounted(() => {
  load().catch((cause: unknown) => {
    toasts.showError(cause);
  });
});
watch(projectId, () => {
  load().catch((cause: unknown) => {
    toasts.showError(cause);
  });
});

/** Ajoute ou met à jour la nature dans le projet ; « Annuler » remet l'épinglage d'avant. */
function pin(nature: StepNature): void {
  const project = projectId.value;
  if (project === null) return;
  const before = nature.pinned;
  guard(async () => {
    await steps.pin(project, nature.id, nature.version);
    const done = before === null ? "ajoutée au projet" : `passée en ${nature.version}`;
    toasts.show(`${nature.name} ${done}.`, {
      action: { label: "Annuler", run: () => steps.pin(project, nature.id, before) },
    });
  });
}

function remove(nature: StepNature): void {
  const project = projectId.value;
  if (project === null || nature.pinned === null) return;
  const before = nature.pinned;
  guard(async () => {
    await steps.pin(project, nature.id, null);
    toasts.show(`${nature.name} retirée du projet.`, {
      action: { label: "Annuler", run: () => steps.pin(project, nature.id, before) },
    });
  });
}

function check(): void {
  checking.value = true;
  guard(async () => {
    try {
      const result = await steps.check(projectId.value);
      toasts.show(result.message);
    } finally {
      checking.value = false;
    }
  });
}
</script>

<template>
  <section class="catalog" :aria-labelledby="ids.title">
    <header class="catalog__header">
      <BaseButton variant="link" @click="navigation.closeSteps()">← Retour</BaseButton>
      <div class="catalog__title-row">
        <h1 :id="ids.title" class="catalog__title">Catalogue des étapes</h1>
        <span v-if="source" class="catalog__source">{{ source.name }} · {{ source.updated }}</span>
        <span v-if="source?.origin === 'downloaded'" class="catalog__signed">✓ signé</span>
        <span v-else-if="source" class="catalog__muted">intégré à Arnod</span>
        <span class="catalog__spacer" />
        <span v-if="checkedAt" class="catalog__muted">Vérifié le {{ checkedAt }}</span>
        <BaseButton :disabled="checking" @click="check()">
          {{ checking ? "Vérification…" : "Vérifier maintenant" }}
        </BaseButton>
      </div>
      <p class="catalog__text">
        Les natures d'étape viennent d'un dépôt public, mis à jour comme des définitions
        d'antivirus. Arnod vérifie la signature à chaque mise à jour ; une nature n'entre dans un
        projet que si vous l'y ajoutez, à une version fixée.
      </p>
    </header>
    <div
      class="catalog__tabs"
      role="tablist"
      aria-label="Natures affichées"
      @keydown="onTablistKeydown"
    >
      <button
        v-for="item in filters"
        :key="item.id"
        type="button"
        role="tab"
        class="catalog__tab"
        :aria-selected="filter === item.id"
        :aria-controls="ids.table"
        :tabindex="filter === item.id ? 0 : -1"
        @click="filter = item.id"
      >
        {{ item.label }} <span class="catalog__count">{{ counts[item.id] }}</span>
      </button>
    </div>
    <div class="catalog__body">
      <table :id="ids.table" class="catalog__table" :aria-labelledby="ids.title">
        <thead>
          <tr>
            <th scope="col">Nature d'étape</th>
            <th scope="col">Famille</th>
            <th scope="col">Moteur</th>
            <th scope="col">Éditeur</th>
            <th scope="col">Version</th>
            <th scope="col"><span class="visually-hidden">Dans le projet</span></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="nature in shown"
            :key="nature.id"
            :class="{ 'catalog__row--selected': selected?.id === nature.id }"
          >
            <th scope="row">
              <button
                type="button"
                class="catalog__name"
                :aria-pressed="selected?.id === nature.id"
                :aria-controls="ids.detail"
                @click="selectedId = nature.id"
              >
                <span class="catalog__name-line">
                  {{ nature.name }}
                  <span v-if="nature.update" class="catalog__tag">Mise à jour</span>
                  <span v-else-if="nature.new" class="catalog__tag catalog__tag--new">Nouveau</span>
                </span>
                <span class="catalog__muted">{{ nature.title }}</span>
              </button>
            </th>
            <td>
              <NaturePill :name="FAMILY_LABELS[nature.family]" :family="nature.family" />
            </td>
            <td class="catalog__mono">{{ engineLabel(nature.engine) }}</td>
            <td>{{ nature.publisher }}</td>
            <td class="catalog__mono catalog__version">{{ versionLabel(nature) }}</td>
            <td class="catalog__action">
              <template v-if="projectId !== null">
                <BaseButton v-if="nature.update" @click="pin(nature)">Mettre à jour</BaseButton>
                <span v-else-if="nature.inProject" class="catalog__state">✓ Dans le projet</span>
                <BaseButton v-else @click="pin(nature)">Ajouter au projet</BaseButton>
              </template>
            </td>
          </tr>
        </tbody>
      </table>

      <aside v-if="selected" :id="ids.detail" class="detail" :aria-label="`Fiche ${selected.name}`">
        <p class="detail__kicker">
          Nature d'étape · <span>{{ FAMILY_LABELS[selected.family] }}</span>
        </p>
        <h2 class="detail__title">{{ selected.name }} · {{ selected.title }}</h2>
        <p class="detail__meta">{{ meta }}</p>
        <p class="detail__text">{{ selected.description }}</p>
        <h3 class="detail__section">Ce qu'elle demande</h3>
        <ul class="detail__rules">
          <li v-for="need in selected.requires" :key="need">{{ need }}</li>
          <li>
            Moteur {{ engineLabel(selected.engine)
            }}<template v-if="selected.engine.kind === 'wasm'"> isolé, module signé</template
            ><template v-if="!selected.runnable"> · livré avec une prochaine version</template>
          </li>
        </ul>
        <h3 class="detail__section">Formulaire de l'étape</h3>
        <dl class="detail__fields">
          <dt>{{ selected.subject.label }}</dt>
          <dd class="catalog__mono">{{ selected.subject.placeholder || "texte" }}</dd>
          <template v-for="field in selected.form" :key="field.key">
            <dt>{{ field.label }}</dt>
            <dd>{{ fieldKindLabel(field) }}</dd>
          </template>
        </dl>
        <template v-if="selected.detect.length > 0">
          <h3 class="detail__section">Ce qu'Arnod reconnaît</h3>
          <ul class="detail__rules">
            <li v-for="(rule, index) in selected.detect" :key="index">{{ ruleLabel(rule) }}</li>
          </ul>
        </template>
        <template v-if="projectId !== null && selected.origin === 'catalog'">
          <h3 class="detail__section">
            {{ selected.inProject ? "Dans le projet" : "Une fois ajoutée au projet" }}
            <template v-if="projectName"> {{ projectName }}</template>
          </h3>
          <dl class="detail__fields">
            <template v-for="item in afterAdd" :key="item.id">
              <dt>
                {{ item.name
                }}<template v-if="item.id === selected.id && !selected.inProject">
                  · ajoutée</template
                >
              </dt>
              <dd class="catalog__mono">{{ item.pinned ?? item.version }}</dd>
            </template>
          </dl>
          <p class="detail__note">
            La version est fixée dans le projet : vos collègues et la commande arnod utilisent
            exactement la même. Une nouvelle version est proposée, jamais imposée.
          </p>
          <div class="detail__actions">
            <BaseButton v-if="!selected.inProject" variant="primary" @click="pin(selected)"
              >Ajouter au projet</BaseButton
            >
            <BaseButton v-else-if="selected.update" variant="primary" @click="pin(selected)"
              >Mettre à jour en {{ selected.version }}</BaseButton
            >
            <BaseButton v-if="selected.pinned !== null" @click="remove(selected)"
              >Retirer du projet</BaseButton
            >
          </div>
          <p v-if="selected.repository" class="detail__note">
            Dépôt : <span class="catalog__mono">{{ selected.repository }}</span>
          </p>
        </template>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.catalog {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.5rem 2rem;
}

.catalog__header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}

.catalog__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.catalog__title {
  margin: 0;
  font-size: var(--text-display);
  font-weight: 600;
}

.catalog__spacer {
  flex: 1;
}

.catalog__signed {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-success);
}

.catalog__tabs {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.catalog__tab {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.catalog__tab[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  font-weight: 600;
  color: var(--color-text);
}

.catalog__tab:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.catalog__count {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.catalog__name-line {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.catalog__tag {
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-chip);
}

.catalog__tag--new {
  color: var(--color-text);
  background: var(--color-accent-soft);
}

.catalog__version {
  white-space: nowrap;
}

.catalog__action {
  text-align: right;
  white-space: nowrap;
}

.catalog__source {
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-muted);
  background: var(--color-surface);
}

.catalog__text {
  margin: 0;
  max-width: 52rem;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.catalog__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
  align-items: start;
  gap: 1.25rem;
}

@media (width < 60rem) {
  .catalog__body {
    grid-template-columns: minmax(0, 1fr);
  }
}

.catalog__table {
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  border-collapse: separate;
  border-spacing: 0;
  overflow: hidden;
  font-size: var(--text-body);
  background: var(--color-surface);
}

.catalog__table th,
.catalog__table td {
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: middle;
}

.catalog__table thead th {
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
  background: var(--color-sidebar);
}

.catalog__table tbody tr:last-child > * {
  border-bottom: 0;
}

.catalog__row--selected > * {
  background: var(--color-accent-soft);
}

.catalog__name {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.125rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.catalog__name:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.catalog__muted {
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.catalog__mono {
  font-family: var(--font-mono);
  font-size: var(--text-body);
}

.catalog__state {
  font-weight: 600;
  color: var(--color-success);
}

.detail {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  font-size: var(--text-body);
  background: var(--color-surface);
}

.detail__kicker {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.detail__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.detail__meta,
.detail__note {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.detail__text {
  margin: 0;
}

.detail__section {
  margin: 0.5rem 0 0;
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.detail__fields {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.25rem 0.875rem;
  margin: 0;
}

.detail__fields dt {
  color: var(--color-muted);
}

.detail__fields dd {
  margin: 0;
}

.detail__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.detail__rules {
  margin: 0;
  padding-left: 1.125rem;
}
</style>
