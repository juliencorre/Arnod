<script setup lang="ts">
/**
 * Projet vide, ni requête ni contrat (docs/plan-mvp-d-barre-laterale.md, D2 ;
 * docs/plan-accueil-du-projet.md, PA7 ; 1.2-d, d bis) : quatre points de départ, reprendre
 * l'existant, décrire un contrat, écrire un test, configurer un environnement ; puis les sections
 * masquées, chacune avec sa raison d'être.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import type { SectionIconName } from "@/components/ui/sectionIcons";
import { useGuard } from "@/composables/useGuard";
import type { HomeStart } from "@/lib/home";
import { MORE_SECTIONS, useTemplatesStore } from "@/stores/templates";

const props = defineProps<{
  projectId: string;
  /** Niveau du titre, sous celui de la page. */
  level: "h2" | "h3";
}>();
const emit = defineEmits<{ start: [id: HomeStart] }>();

const templates = useTemplatesStore();
const guard = useGuard();
const cardLevel = computed(() => (props.level === "h2" ? "h3" : "h4"));

/** Points de départ, dans l'ordre de la maquette ; « Importer… » reconnaît seul le format. */
const STARTS: {
  id: HomeStart;
  icon: SectionIconName;
  title: string;
  text: string;
  action: string;
}[] = [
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

/** Sections disponibles et masquées (1.2-d bis). */
const hidden = computed(() =>
  MORE_SECTIONS.filter((section) => !templates.sectionShown(props.projectId, section.id)),
);
</script>

<template>
  <div class="starts">
    <component :is="level" class="starts__question">Par où commencer ?</component>
    <ul class="starts__cards">
      <li v-for="item in STARTS" :key="item.id" class="starts__card">
        <SectionIcon :name="item.icon" class="starts__icon" />
        <component :is="cardLevel" class="starts__title">{{ item.title }}</component>
        <p class="starts__text">{{ item.text }}</p>
        <BaseButton class="starts__action" @click="emit('start', item.id)">{{
          item.action
        }}</BaseButton>
      </li>
    </ul>
    <!-- V4 (1.2-d bis, R21) : les autres sections. -->
    <section v-if="hidden.length > 0" class="starts__more" aria-label="Autres sections">
      <component :is="level" class="starts__more-title"
        >Autres sections · {{ hidden.length }}</component
      >
      <ul class="starts__list">
        <li v-for="section in hidden" :key="section.id" class="starts__item">
          <b>{{ section.title }}</b>
          <span class="starts__hint">{{ section.hint }}</span>
          <BaseButton
            variant="link"
            :aria-label="`Afficher ${section.title}`"
            @click="guard(() => templates.showSection(projectId, section.id, true))"
            >Afficher</BaseButton
          >
        </li>
      </ul>
      <p class="starts__hint">Une section s'affiche seule à sa première utilisation.</p>
    </section>
  </div>
</template>

<style scoped>
.starts {
  container-type: inline-size;
}

.starts__question {
  margin: 0.5rem 0 0.75rem;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.starts__cards {
  display: grid;
  /* Les quatre actions occupent des rangées complètes, même en vue partagée. */
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.starts__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.starts__icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-link);
}

.starts__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.starts__text {
  flex: 1;
  margin: 0;
  line-height: 1.5;
  color: var(--color-muted);
}

.starts__action {
  align-self: flex-start;
  margin-top: 0.5rem;
  white-space: nowrap;
}

.starts__more {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-top: 1.25rem;
}

.starts__more-title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.starts__list {
  margin: 0;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  list-style: none;
  background: var(--color-surface);
}

.starts__item {
  display: grid;
  grid-template-columns: minmax(9rem, 0.3fr) 1fr auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.375rem 1rem;
}

.starts__item + .starts__item {
  border-top: 1px solid var(--color-border);
}

.starts__hint {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

@container (width < 48rem) {
  .starts__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .starts__card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    gap: 0.375rem 0.625rem;
    padding: 0.75rem;
  }

  .starts__text,
  .starts__action {
    grid-column: 2;
  }

  .starts__action {
    justify-self: start;
    margin-top: 0.25rem;
  }
}

@container (width < 28rem) {
  .starts__cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .starts__item {
    grid-template-columns: 1fr auto;
    row-gap: 0.125rem;
  }

  .starts__item .starts__hint {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>
