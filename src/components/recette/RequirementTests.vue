<script setup lang="ts">
/**
 * Tests qui couvrent une exigence (6.2-a, 6.2-b) : leur critère, leur version métier et leur dernier
 * résultat ; en créer un, en lier un. Un test encore lié à une exigence terminée le dit, avec de quoi
 * retirer ce lien.
 */
import { computed, useId } from "vue";

import { countLabel } from "@/lib/format";
import { folderOf } from "@/lib/review";
import { versionNumber } from "@/lib/requirements";
import type { Product, RequirementDetail } from "@/types/ipc";

const props = defineProps<{
  detail: RequirementDetail;
  product: Product | null;
  level: "h3" | "h4";
}>();
const emit = defineEmits<{
  open: [path: string];
  create: [];
  link: [];
  /** Retire du test `path` son lien vers l'exigence terminée `ended`. */
  unlink: [path: string, ended: string];
}>();

const titleId = useId();
const tests = computed(() => props.detail.tests);
const toReview = computed(() => tests.value.filter((t) => t.review).length);
/** Tests encore liés à une exigence terminée. */
const stale = computed(() => tests.value.filter((t) => t.endedLinks.length > 0));

function versionOf(version: string | null): string {
  if (version !== null) return versionNumber(props.product, version);
  return props.product?.versions[0]?.number ?? "—";
}
</script>

<template>
  <section class="req__section" :aria-labelledby="titleId">
    <div class="page__part">
      <component :is="level" :id="titleId">Tests qui la couvrent</component>
      <span class="page__count">
        <template v-if="tests.some((t) => t.result !== null)">
          {{ detail.passed }}/{{ countLabel(tests.length, "réussi", "réussis") }}
        </template>
        <template v-else>{{ tests.length }}</template>
        <template v-if="toReview > 0"> · {{ toReview }} à revoir</template>
      </span>
      <span class="page__end req__adds">
        <button type="button" class="link req__add" @click="emit('create')">+ Créer un test</button>
        <button type="button" class="link req__add" @click="emit('link')">+ Lier un test</button>
      </span>
    </div>
    <div v-if="tests.length > 0" class="page__card">
      <table class="page__table req__table" :aria-label="`Tests de ${detail.requirement.id}`">
        <thead>
          <tr>
            <th scope="col">Test</th>
            <th scope="col">Critère</th>
            <th scope="col">Version</th>
            <th scope="col">Dernier</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in tests" :key="t.path">
            <td>
              <button type="button" class="link" @click="emit('open', t.path)">{{ t.name }}</button>
              <span v-if="t.review" class="req__revoir">{{ " ⟲ à revoir" }}</span>
              {{ " " }}
              <span class="req__quiet"
                >{{ folderOf(t.path)
                }}<template v-if="t.endedLinks.length > 0">
                  · lié aussi à {{ t.endedLinks.join(", ") }}, terminée</template
                ></span
              >
            </td>
            <td>
              <template v-if="t.criteria.length === 0">toute</template>
              <span v-for="id in t.criteria" :key="id" class="page__chip req__chip">{{
                `${id} `
              }}</span>
            </td>
            <td>
              <span class="page__chip req__chip">{{ versionOf(t.version) }}</span>
            </td>
            <td class="req__result">
              <span v-if="t.result === true" class="req__ok">✓ Réussi</span>
              <span v-else-if="t.result === false" class="req__ko">✕ Échec</span>
              <span v-else class="req__quiet">jamais joué</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="page__muted">Aucun test ne la couvre encore.</p>
    <p v-for="t in stale" :key="t.path" class="page__notice" role="note">
      <span>
        « {{ t.name }} » couvre encore {{ t.endedLinks.join(", ") }}, terminée. Mettre à jour le
        test ou
        <template v-for="(ended, index) in t.endedLinks" :key="ended"
          ><template v-if="index > 0">, </template
          ><button type="button" class="link" @click="emit('unlink', t.path, ended)">
            retirer le lien vers {{ ended }}
          </button></template
        >.
      </span>
    </p>
  </section>
</template>

<style scoped>
.req__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.req__adds {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.75rem;
}

.req__add {
  flex: none;
  font-size: var(--text-small);
  white-space: nowrap;
}

.req__quiet {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.req__revoir {
  font-size: var(--text-small);
  white-space: nowrap;
}

.req__chip {
  margin: 0 0.25rem 0 0;
}

.req__result {
  white-space: nowrap;
}

.req__ok {
  color: var(--color-success);
}

.req__ko {
  color: var(--color-danger);
}
</style>
