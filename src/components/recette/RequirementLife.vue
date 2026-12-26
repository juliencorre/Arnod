<script setup lang="ts">
/**
 * Cycle de vie d'une exigence (6.2-a, 6.2-b) : son dossier, ce qu'elle est, la version métier où elle
 * commence, celle où elle finit, et l'exigence qu'elle remplace ou qui la remplace.
 */
import { useId } from "vue";

import {
  CRITICALITY_LABELS,
  folderLabel,
  KIND_LABELS,
  versionNumber,
  versionRange,
} from "@/lib/requirements";
import type { Product, RequirementDetail } from "@/types/ipc";

defineProps<{
  detail: RequirementDetail;
  product: Product | null;
  /** La barre ne dit pas déjà son type et sa criticité. */
  kind: boolean;
  level: "h3" | "h4";
}>();
const emit = defineEmits<{ openFolder: []; open: [id: string] }>();

const titleId = useId();
</script>

<template>
  <section class="req__section" :aria-labelledby="titleId">
    <component :is="level" :id="titleId" class="page__part">Cycle de vie</component>
    <dl class="page__rows">
      <div>
        <dt>Dossier</dt>
        <dd>
          <button type="button" class="link" @click="emit('openFolder')">
            {{ folderLabel(detail.folder) }}
          </button>
        </dd>
      </div>
      <div v-if="kind">
        <dt>Type</dt>
        <dd>
          {{ KIND_LABELS[detail.requirement.type] }} · Criticité
          {{ CRITICALITY_LABELS[detail.requirement.criticality].toLowerCase() }}
        </dd>
      </div>
      <div>
        <dt>Produit</dt>
        <dd>{{ product?.name ?? detail.requirement.product }}</dd>
      </div>
      <div>
        <dt>Créée en</dt>
        <dd>{{ versionNumber(product, detail.requirement.since) }}</dd>
      </div>
      <div>
        <dt>Fin</dt>
        <dd>
          <template v-if="detail.requirement.until">
            {{ versionNumber(product, detail.requirement.until) }}
            <span class="req__quiet">· dernière version où elle s'applique</span>
          </template>
          <template v-else> aucune <span class="req__quiet">· toujours en vigueur</span> </template>
        </dd>
      </div>
      <div v-if="detail.replaces">
        <dt>Remplace</dt>
        <dd>
          <button type="button" class="link req__mono" @click="emit('open', detail.replaces.id)">
            {{ detail.replaces.id }}
          </button>
          {{ detail.replaces.title }}
          <span class="req__quiet">· {{ versionRange(product, detail.replaces) }}</span>
        </dd>
      </div>
      <div v-if="detail.replacedBy">
        <dt>Remplacée par</dt>
        <dd>
          <button type="button" class="link req__mono" @click="emit('open', detail.replacedBy.id)">
            {{ detail.replacedBy.id }}
          </button>
          {{ detail.replacedBy.title }}
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.req__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.req__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}
</style>
