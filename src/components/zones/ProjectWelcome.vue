<script setup lang="ts">
/**
 * Projet ouvert sans onglet (fenêtre principale) : son nom, son dossier et de quoi commencer.
 * Un projet vide (ni requête ni contrat) propose quatre points de départ
 * (docs/plan-mvp-d-barre-laterale.md, D2, écran 1.2-d) : reprendre l'existant, décrire un
 * contrat, écrire une requête, configurer un environnement. Sinon, les requêtes sont dans la
 * barre latérale.
 */
import { computed, ref } from "vue";

import ContractDialog from "@/components/contracts/ContractDialog.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import type { SectionIconName } from "@/components/ui/sectionIcons";
import NewEnvironmentDialog from "@/components/workbench/NewEnvironmentDialog.vue";
import { useContractAdd } from "@/composables/useContractAdd";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useImportStore } from "@/stores/imports";
import { useNavigationStore } from "@/stores/navigation";
import { MORE_SECTIONS, useTemplatesStore } from "@/stores/templates";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ projectId: string }>();
const templates = useTemplatesStore();
/** Sections disponibles et masquées (1.2-d bis). */
const hiddenSections = computed(() =>
  MORE_SECTIONS.filter((s) => !templates.sectionShown(props.projectId, s.id)),
);

const catalog = useCatalogStore();
const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const guard = useGuard();
const imports = useImportStore();
const navigation = useNavigationStore();
const project = computed(() => catalog.projectById(props.projectId));
const empty = computed(
  () =>
    (workbench.trees[props.projectId]?.nodes.length ?? 0) === 0 &&
    (contracts.lists[props.projectId]?.length ?? 0) === 0,
);
const adding = useContractAdd(() => props.projectId);
const { mode, text, error, busy } = adding;
const creatingEnvironment = ref(false);

// Accès directs à la racine du référentiel, dans le même ordre que la barre latérale.
// Borner le travail au premier écran, y compris pour un grand projet.
const shortcuts = computed(() => {
  const id = props.projectId;
  const entries = (workbench.trees[id]?.tests ?? []).slice(0, 6).map((node) => {
    if (node.kind === "request") {
      return {
        path: node.path,
        name: node.name,
        icon: "requests" as const,
        detail: node.method ?? "Requête illisible",
        open: () => workbench.openRequest(id, node.path),
      };
    }
    return {
      path: node.path,
      name: node.name,
      icon: node.test ? ("tests" as const) : ("folder" as const),
      detail: node.test
        ? countLabel(node.steps, "étape", "étapes")
        : countLabel(node.requestCount, "requête", "requêtes"),
      open: () =>
        node.test ? workbench.openTest(id, node.path) : workbench.openFolder(id, node.path),
    };
  });
  const services = (contracts.lists[id] ?? []).slice(0, 6 - entries.length).map((contract) => ({
    path: contract.path,
    name: contract.name,
    icon: "contracts" as const,
    detail: contract.error
      ? "Contrat illisible"
      : countLabel(contract.operationCount, "endpoint", "endpoints"),
    open: () => contracts.show(id, contract.path),
  }));
  return [...entries, ...services];
});

type Start = "import" | "contract" | "test" | "environment";

/**
 * Points de départ, dans l'ordre de la maquette. « Importer… » ouvre l'import (lot C, 2.3-b) :
 * collection Bruno ou contrat OpenAPI, format reconnu par le cœur.
 */
const STARTS: { id: Start; icon: SectionIconName; title: string; text: string; action: string }[] =
  [
    {
      id: "import",
      icon: "import",
      title: "Reprendre l'existant",
      text: "Une collection Bruno ou un fichier OpenAPI : vos requêtes deviennent des tests.",
      action: "Importer…",
    },
    {
      id: "contract",
      icon: "contracts",
      title: "Décrire un contrat de service",
      text: "Ses endpoints, le corps et les réponses attendus. Vous y écrirez vos premiers tests.",
      action: "+ Contrat",
    },
    {
      id: "test",
      icon: "tests",
      title: "Écrire un test",
      text: "Directement dans le référentiel de tests, sans contrat.",
      action: "+ Test",
    },
    {
      id: "environment",
      icon: "environment",
      title: "Configurer un environnement",
      text: "Ses variables, comme baseUrl. Vous pouvez aussi le faire au premier envoi.",
      action: "+ Environnement",
    },
  ];

function start(id: Start): void {
  if (id === "import") imports.open(props.projectId, navigation.currentWorkspaceId);
  else if (id === "contract") adding.choose("template");
  else if (id === "test") guard(() => workbench.createTest(props.projectId, ""));
  else creatingEnvironment.value = true;
}

/** L'environnement créé s'ouvre dans la page des environnements (3.3-a, AM43). */
function onEnvironmentCreated(name: string): void {
  creatingEnvironment.value = false;
  guard(() => workbench.openEnvironments(props.projectId, name));
}
</script>

<template>
  <div v-if="project" class="start">
    <header class="start__head">
      <div class="start__identity">
        <h1 class="start__title">{{ project.name }}</h1>
        <code class="start__path">{{ project.path }}</code>
      </div>
      <BaseButton v-if="!empty" variant="primary" @click="start('test')">+ Nouveau test</BaseButton>
    </header>
    <template v-if="empty">
      <h2 class="start__question">Par où commencer ?</h2>
      <ul class="start__cards">
        <li v-for="item in STARTS" :key="item.id" class="start__card">
          <SectionIcon :name="item.icon" />
          <h3 class="start__card-title">{{ item.title }}</h3>
          <p class="start__card-text">{{ item.text }}</p>
          <BaseButton class="start__action" @click="start(item.id)">{{ item.action }}</BaseButton>
        </li>
      </ul>
      <!-- V4 (1.2-d bis, R21) : les autres sections, chacune avec sa raison d'être. -->
      <section v-if="hiddenSections.length > 0" class="start__more" aria-label="Autres sections">
        <h2 class="start__more-title">Autres sections · {{ hiddenSections.length }}</h2>
        <ul class="start__more-list">
          <li v-for="section in hiddenSections" :key="section.id" class="start__more-item">
            <b>{{ section.title }}</b>
            <span class="start__more-hint">{{ section.hint }}</span>
            <BaseButton
              variant="link"
              :aria-label="`Afficher ${section.title}`"
              @click="templates.showSection(projectId, section.id, true)"
              >Afficher</BaseButton
            >
          </li>
        </ul>
        <p class="start__more-hint">Une section s'affiche seule à sa première utilisation.</p>
      </section>
    </template>
    <template v-else>
      <h2 class="start__question">Accès rapide</h2>
      <ul class="start__shortcuts">
        <li v-for="item in shortcuts" :key="item.path">
          <button type="button" class="start__open" @click="guard(item.open)">
            <SectionIcon :name="item.icon" />
            <span class="start__name">{{ item.name }}</span>
            <span class="start__detail">{{ item.detail }}</span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="m6 3.5 4.5 4.5L6 12.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </li>
      </ul>
      <p class="start__more-hint">
        Retrouvez tout le projet dans la barre latérale. Pour comparer deux requêtes, glissez un
        onglet sur un bord de la fenêtre.
      </p>
    </template>
    <ContractDialog
      v-model:text="text"
      :mode="mode"
      :error="error"
      :busy="busy"
      @close="adding.close"
      @submit="adding.submit"
      @file="adding.pickFile"
      @mode="adding.switchMode"
    />
    <NewEnvironmentDialog
      v-if="creatingEnvironment"
      :open="creatingEnvironment"
      :project-id="projectId"
      @close="creatingEnvironment = false"
      @created="onEnvironmentCreated"
    />
  </div>
</template>

<style scoped>
.start__more {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-top: 1rem;
}

.start__more-title {
  margin: 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.start__more-list,
.start__shortcuts {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.start__more-item,
.start__open {
  display: grid;
  align-items: center;
  gap: 0.75rem;
  padding: 0.375rem 1rem;
}

.start__more-item {
  grid-template-columns: minmax(9rem, 0.3fr) 1fr auto;
}

.start__more-item + .start__more-item,
.start__shortcuts li + li {
  border-top: 1px solid var(--color-border);
}

.start__more-hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.start__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}

.start__identity {
  min-width: 0;
  overflow-wrap: anywhere;
}

.start__title {
  margin: 0 0 0.375rem;
  font-size: var(--text-display);
  font-weight: 600;
}

.start__path,
.start__detail {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.start__open {
  grid-template-columns: auto 1fr auto auto;
  width: 100%;
  min-height: 3.25rem;
  border: none;
  border-radius: var(--radius-lg);
  font: inherit;
  color: var(--color-muted);
  text-align: left;
  background: none;
  cursor: pointer;
}

.start__open:hover {
  background: var(--color-bg);
}

.start__open:active {
  background: var(--color-accent-soft);
}

.start__name {
  color: var(--color-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.start__open .section-icon,
.start__card .section-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-link);
}

/* Projet vide : quatre points de départ en cartes (1.2-d). */
.start {
  container-type: inline-size;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  width: 100%;
  max-width: 72rem;
  min-width: 0;
  margin-inline: auto;
  padding: 2rem clamp(1.25rem, 3vw, 2.5rem);
}

.start__question {
  margin: 1.25rem 0 0.75rem;
  font-size: var(--text-body-large);
  font-weight: 600;
  color: var(--color-text);
}

.start__cards {
  display: grid;
  /* Les quatre actions occupent des rangées complètes, même en vue partagée. */
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.start__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.start__card-title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.start__card-text {
  flex: 1;
  margin: 0;
  line-height: 1.5;
  color: var(--color-muted);
}

.start__action {
  align-self: flex-start;
  margin-top: 0.5rem;
  white-space: nowrap;
}

@container (width < 48rem) {
  .start__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .start__card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    gap: 0.375rem 0.625rem;
    padding: 0.75rem;
  }

  .start__card-text,
  .start__action {
    grid-column: 2;
  }

  .start__action {
    justify-self: start;
    margin-top: 0.25rem;
  }
}

@container (width < 28rem) {
  .start__cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .start__more-item {
    grid-template-columns: 1fr auto;
    row-gap: 0.125rem;
  }

  .start__more-item .start__more-hint {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>
