<script setup lang="ts">
/**
 * Catalogue des étapes (K1, K2 ; V6 lot A, `docs/plan-v6.md`, 4.4-c et 4.4-d), sous la barre
 * commune : les natures de l'index signé, vues depuis le projet courant (dans le projet, mises à
 * jour, nouvelles) ; la nature choisie montre sa fiche à droite, avec « Ajouter au projet » ou
 * « Mettre à jour ». Le cœur vérifie, épingle et dit ce qui est nouveau ; cette vue filtre et compte.
 */
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import NaturePill from "@/components/steps/NaturePill.vue";
import BarFact from "@/components/ui/BarFact.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import PageBar from "@/components/ui/PageBar.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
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
import { vTitleIfCut } from "@/lib/truncate";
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
const ids = { title: useId(), detail: useId() };
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, 44);

/** D'où l'on vient : un clic y ramène. */
const back = computed(() => ({
  label: navigation.stepsOrigin,
  title: "Retour",
  open: () => {
    navigation.closeSteps();
  },
}));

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
  CATALOG_FILTERS.filter((f) => projectId.value !== null || f.id === "all" || f.id === "new").map(
    (f) => ({ ...f, count: counts.value[f.id] }),
  ),
);

/** Nature dont la fiche est montrée ; la choisir de nouveau la referme. */
const selectedId = ref<string | null>(null);
const selected = computed(() => shown.value.find((n) => n.id === selectedId.value) ?? null);

function toggle(nature: StepNature): void {
  selectedId.value = selected.value?.id === nature.id ? null : nature.id;
}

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
  <section ref="root" class="page catalog" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      title="Catalogue des étapes"
      heading="h1"
      :crumbs="[back]"
      help-label="Aide sur le catalogue des étapes"
    >
      <template v-if="source" #facts="{ reduced }">
        <BarFact class="catalog__source" :text="`${source.name} · ${source.updated}`" />
        <BarFact v-if="source.origin === 'downloaded'" text="✓ signé" tone="ok" />
        <BarFact v-else text="intégré à Arnod" />
        <BarFact v-if="checkedAt && !reduced" :text="`vérifié le ${checkedAt}`" />
      </template>
      <template #help>
        <p>
          Les natures d'étape viennent d'un dépôt public, mis à jour comme des définitions
          d'antivirus. Arnod vérifie la signature à chaque mise à jour.
        </p>
        <p>
          Une nature n'entre dans un projet que si vous l'y ajoutez, à une version fixée : vos
          collègues et la commande arnod utilisent exactement la même. Une nouvelle version est
          proposée, jamais imposée.
        </p>
      </template>
      <template #main>
        <BaseButton :disabled="checking" @click="check()">
          {{ checking ? "Vérification…" : "Vérifier maintenant" }}
        </BaseButton>
      </template>
    </PageBar>

    <div class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div class="page__body">
        <div>
          <SegmentedControl v-model="filter" label="Natures affichées" :options="filters" />
        </div>
        <div class="page__card">
          <table class="page__table catalog__table" :aria-labelledby="ids.title">
            <thead>
              <tr>
                <th scope="col">Nature d'étape</th>
                <template v-if="!selected">
                  <th scope="col">Famille</th>
                  <th scope="col">Moteur</th>
                  <th scope="col">Éditeur</th>
                </template>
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
                  <span class="catalog__nature">
                    <button
                      type="button"
                      class="link catalog__name"
                      :aria-expanded="selected?.id === nature.id"
                      :aria-controls="selected?.id === nature.id ? ids.detail : undefined"
                      @click="toggle(nature)"
                    >
                      {{ nature.name }}
                    </button>
                    <span v-if="nature.update" class="catalog__tag">Mise à jour</span>
                    <span v-else-if="nature.new" class="catalog__tag catalog__tag--new"
                      >Nouveau</span
                    >
                    <span v-title-if-cut class="catalog__what">{{ nature.title }}</span>
                  </span>
                </th>
                <template v-if="!selected">
                  <td>
                    <NaturePill :name="FAMILY_LABELS[nature.family]" :family="nature.family" />
                  </td>
                  <td class="catalog__mono">{{ engineLabel(nature.engine) }}</td>
                  <td>{{ nature.publisher }}</td>
                </template>
                <td class="catalog__mono">{{ versionLabel(nature) }}</td>
                <td class="catalog__action">
                  <template v-if="projectId !== null">
                    <BaseButton v-if="nature.update" small @click="pin(nature)"
                      >Mettre à jour</BaseButton
                    >
                    <span v-else-if="nature.inProject" class="catalog__state"
                      >✓ Dans le projet</span
                    >
                    <BaseButton v-else small @click="pin(nature)">{{
                      selected ? "Ajouter" : "Ajouter au projet"
                    }}</BaseButton>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <aside
        v-if="selected"
        :id="ids.detail"
        class="page__side detail"
        :aria-label="`Fiche ${selected.name}`"
      >
        <div class="detail__head">
          <p class="detail__meta">Nature d'étape · {{ FAMILY_LABELS[selected.family] }}</p>
          <h2 class="detail__title">{{ selected.name }} · {{ selected.title }}</h2>
          <p class="detail__meta">{{ meta }}</p>
        </div>
        <div v-if="projectId !== null && selected.origin === 'catalog'" class="detail__actions">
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
          <p v-if="selected.repository" class="detail__meta">
            Dépôt : <span class="catalog__mono">{{ selected.repository }}</span>
          </p>
        </template>
      </aside>
    </div>
  </section>
</template>

<style scoped>
/* Une nature sur une ligne : son nom, son repère, puis ce qu'elle fait, coupé au besoin. */
.catalog__nature {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  min-width: 0;
}

.catalog__table th[scope="row"] {
  max-width: 0;
  width: 45%;
}

.catalog__name {
  flex: none;
  font-weight: 600;
  color: var(--color-text);
}

.catalog__what {
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-small);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.catalog__tag {
  flex: none;
  padding: 0 0.375rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-link);
  background-color: var(--color-chip);
}

.catalog__tag--new {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.catalog__row--selected {
  background-color: var(--color-accent-soft);
}

.catalog__row--selected .catalog__tag {
  background-color: var(--color-surface);
}

.catalog__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.catalog__table td {
  white-space: nowrap;
}

.catalog__action {
  text-align: right;
}

.catalog__state {
  font-weight: 600;
  color: var(--color-success);
}

.detail__head {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.detail__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.detail__text,
.detail__meta {
  margin: 0;
}

.detail__meta {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.detail__section {
  margin: 0.25rem 0 -0.375rem;
  font-size: var(--text-small);
  font-weight: 600;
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
