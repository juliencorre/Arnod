<script setup lang="ts">
/** Premier lancement (2.1-a) : essai immédiat, puis création ou import à la demande. */
import { nextTick, ref, useId, useTemplateRef } from "vue";

import TryStep from "@/components/home/TryStep.vue";
import ProjectForm from "@/components/projects/ProjectForm.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import SectionIcon from "@/components/ui/SectionIcon.vue";
import { useProjectActions } from "@/composables/useProjectActions";
import { useDialogStore } from "@/stores/dialogs";
import { useImportStore } from "@/stores/imports";

const { announceCreated } = useProjectActions();
const dialogs = useDialogStore();
const imports = useImportStore();
const titleId = useId();
const formId = useId();
const createButton = useTemplateRef<HTMLButtonElement>("createButton");
const focused = ref(false);
const creating = ref(false);
const naming = ref(false);

async function cancelCreation(): Promise<void> {
  creating.value = false;
  naming.value = false;
  await nextTick();
  createButton.value?.focus();
}
</script>

<template>
  <section class="first-run" :aria-labelledby="titleId">
    <div class="first-run__column">
      <header class="first-run__intro">
        <img class="first-run__logo" src="../../../src-tauri/icons/128x128.png" alt="" />
        <h1 :id="titleId" class="first-run__title">Bienvenue dans Arnod</h1>
        <p class="first-run__lead">
          Envoyez une requête, vérifiez sa réponse et enchaînez les étapes dans un test.
        </p>
      </header>

      <TryStep autofocus :primary="!naming" @open="focused = $event" />

      <!-- Garder une création commencée si l'on essaie une étape entre-temps. -->
      <div v-if="!focused || creating" class="first-run__cards">
        <div class="first-run__card">
          <button
            ref="createButton"
            type="button"
            class="first-run__create"
            :aria-expanded="creating"
            :aria-controls="formId"
            @click="creating ? cancelCreation() : (creating = true)"
          >
            <SectionIcon name="folder" />
            <span class="first-run__label">Créer un projet</span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3.5 4.5 4.5L6 12.5" />
            </svg>
          </button>
          <div :id="formId">
            <ProjectForm
              v-if="creating"
              mode="firstRun"
              :initial-workspace-id="null"
              @created="announceCreated"
              @filled="naming = $event"
              @cancel="cancelCreation"
            />
          </div>
        </div>
        <section class="first-run__import">
          <SectionIcon name="import" />
          <div class="first-run__label">
            <h2>Importer un projet</h2>
            <p>Bruno, Postman, SoapUI, OpenAPI ou Arnod</p>
          </div>
          <div class="first-run__sources">
            <BaseButton @click="imports.choose(null, null)">Choisir un dossier…</BaseButton>
            <BaseButton variant="link" @click="imports.choose(null, null, true)">
              ou un fichier…
            </BaseButton>
          </div>
        </section>
      </div>
      <div v-else class="first-run__compact">
        <span>Pas encore de projet ?</span>
        <BaseButton @click="dialogs.openNewProject(null)">Créer un projet…</BaseButton>
        <BaseButton @click="imports.open(null, null)">⇩ Importer l'existant…</BaseButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.first-run {
  box-sizing: border-box;
  padding: clamp(2rem, 12vh, 8rem) clamp(1.25rem, 5vw, 4rem) 2rem;
}

.first-run__column {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  max-width: 48rem;
  margin: 0 auto;
}

.first-run__intro {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  text-align: center;
}

.first-run__logo {
  width: 4.25rem;
  height: 4.25rem;
  margin-bottom: 0.375rem;
}

.first-run__title {
  margin: 0;
  font-size: var(--text-display);
  font-weight: 600;
}

.first-run__lead {
  margin: 0;
  font-size: var(--text-body-large);
  color: var(--color-muted);
}

.first-run__cards {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.first-run__create,
.first-run__import {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 0.875rem;
  padding: 1rem 1.25rem;
}

.first-run__create {
  min-height: var(--control-lg);
  width: 100%;
  border: 0;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.first-run__create:hover {
  background: var(--color-bg);
}

.first-run__create > svg:last-child {
  flex: none;
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@media (prefers-reduced-motion: no-preference) {
  .first-run__create > svg:last-child {
    transition: transform 180ms var(--ease-settle);
  }
}

.first-run__create[aria-expanded="true"] > svg:last-child {
  transform: rotate(90deg);
}

.first-run__card {
  container-type: inline-size;
}

.first-run__card .project-form {
  padding: 0 1.25rem 1.25rem;
}

.first-run__import {
  border-top: 1px solid var(--color-border);
  flex-wrap: wrap;
}

.first-run__cards .section-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-link);
}

.first-run__label {
  flex: 1 1 15rem;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.first-run__label h2 {
  margin: 0;
  font: inherit;
}

.first-run__label p {
  margin: 0.125rem 0 0;
  font-size: var(--text-body);
  font-weight: 400;
  color: var(--color-muted);
}

.first-run__sources,
.first-run__compact {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.first-run__compact {
  padding-top: 0.875rem;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
}

@media (height < 44rem) {
  .first-run {
    padding-top: 1.5rem;
  }

  .first-run__column {
    gap: 1rem;
  }

  .first-run__intro {
    margin-bottom: 0;
  }

  .first-run__logo {
    width: 3rem;
    height: 3rem;
  }
}
</style>
