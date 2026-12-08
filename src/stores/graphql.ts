/**
 * GraphQL (docs/plan-v3.md, lot A, R6, écran 4.5-a) : schéma lu par introspection et gardé sur
 * le poste par le cœur, propositions à la saisie. Ce store garde l'état d'affichage : schéma
 * connu par adresse écrite, lecture en cours, explication d'un refus.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { ipc } from "@/lib/ipc";
import { useWorkbenchStore } from "@/stores/workbench";
import type { GraphqlSchema, GraphqlSuggestion } from "@/types/ipc";

function keyOf(projectId: string, url: string): string {
  return `${projectId}\n${url}`;
}

export const useGraphqlStore = defineStore("graphql", () => {
  /** Schéma gardé par projet et adresse écrite ; `null` : aucun. */
  const schemas = ref<Record<string, GraphqlSchema | null>>({});
  /** Lecture en cours, par projet et adresse. */
  const reading = ref<Record<string, boolean>>({});
  /** Pourquoi le schéma n'a pas pu être lu (introspection refusée…), par projet et adresse. */
  const problems = ref<Record<string, string>>({});

  function schemaOf(projectId: string, url: string): GraphqlSchema | null {
    return schemas.value[keyOf(projectId, url)] ?? null;
  }

  /** Relit le schéma gardé pour cette adresse (une fois par adresse). */
  async function load(projectId: string, url: string): Promise<void> {
    const key = keyOf(projectId, url);
    if (key in schemas.value) return;
    schemas.value[key] = await ipc.graphqlSchema(projectId, url);
  }

  /** « Lire le schéma » : introspection avec l'environnement actif du projet. */
  async function introspect(editorKey: string): Promise<void> {
    const workbench = useWorkbenchStore();
    const editor = workbench.editors[editorKey];
    const draft = editor?.draft;
    if (!editor || !draft) return;
    const environment = workbench.activeEnvironment(editor.projectId);
    if (environment === null) {
      throw new Error("Choisissez un environnement pour lire le schéma.");
    }
    const key = keyOf(editor.projectId, draft.url);
    reading.value[key] = true;
    try {
      schemas.value[key] = await ipc.graphqlIntrospect(
        editor.projectId,
        environment,
        editor.path,
        draft,
      );
      Reflect.deleteProperty(problems.value, key);
    } catch (caught) {
      problems.value[key] = caught instanceof Error ? caught.message : String(caught);
    } finally {
      reading.value[key] = false;
    }
  }

  function isReading(projectId: string, url: string): boolean {
    return reading.value[keyOf(projectId, url)] ?? false;
  }

  function problemOf(projectId: string, url: string): string | null {
    return problems.value[keyOf(projectId, url)] ?? null;
  }

  /** Propositions au curseur, d'après le schéma gardé ; aucune sans schéma. */
  async function suggest(
    projectId: string,
    url: string,
    query: string,
    cursor: number,
  ): Promise<GraphqlSuggestion[]> {
    if (schemaOf(projectId, url) === null) return [];
    return ipc.graphqlSuggest(projectId, url, query, cursor);
  }

  return { schemas, load, introspect, schemaOf, isReading, problemOf, suggest };
});
