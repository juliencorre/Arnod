<script setup lang="ts">
/**
 * Tableau de bord des produits (6.7-a, TB1) : une carte par produit (réussite et couverture de
 * la version en cours, exigences critiques sans test, ses versions) et l'activité récente de
 * toutes les validations. Un clic sur un produit ouvre ses versions (6.7-b), sur une version son
 * détail (6.5-b bis).
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { ago, criticalText, percentText, STATE_LABELS, STATE_TONES } from "@/lib/dashboard";
import { countLabel } from "@/lib/format";
import { useDashboardStore } from "@/stores/dashboard";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const guard = useGuard();
const view = computed(() => dashboard.productsOf(props.projectId));

function openProduct(product: string): void {
  guard(() => dashboard.show(props.projectId, { kind: "product", product }));
}

function openVersion(product: string, version: string): void {
  guard(() =>
    dashboard.show(props.projectId, { kind: "version", product, version, environment: null }),
  );
}
</script>

<template>
  <template v-if="view">
    <p v-if="view.products.length === 0" class="page__muted">
      Aucun produit pour l'instant : déclarez-en un dans « Produits et versions ».
    </p>
    <ul v-else class="prods__cards" aria-label="Produits">
      <li v-for="p in view.products" :key="p.id" class="prods__card">
        <div class="prods__card-head">
          <strong class="prods__name">{{ p.name }}</strong>
          <span class="prods__muted">{{
            countLabel(p.requirements, "exigence", "exigences")
          }}</span>
          <BaseButton
            variant="link"
            class="prods__open"
            :aria-label="`Voir les versions de ${p.name}`"
            @click="openProduct(p.id)"
            >Voir <span aria-hidden="true">›</span></BaseButton
          >
        </div>
        <dl class="prods__figures">
          <div>
            <dt>réussite {{ p.currentNumber ?? "" }}</dt>
            <dd>{{ percentText(p.passRate) }}</dd>
          </div>
          <div>
            <dt>exigences couvertes</dt>
            <dd>{{ percentText(p.coverage) }}</dd>
          </div>
          <div>
            <dt>{{ criticalText(p.criticalUncovered).replace(/^\d+ /, "") }}</dt>
            <dd :class="{ prods__alert: p.criticalUncovered > 0 }">
              {{ p.criticalUncovered }}
            </dd>
          </div>
        </dl>
        <ul class="prods__versions" :aria-label="`Versions de ${p.name}`">
          <li v-for="v in p.versions" :key="v.id">
            <button type="button" class="prods__version" @click="openVersion(p.id, v.id)">
              <span class="prods__number">{{ v.number }}</span>
              <span class="prods__rate">{{ percentText(v.passRate) }}</span>
              <StateTag
                class="prods__state"
                :label="STATE_LABELS[v.state]"
                :tone="STATE_TONES[v.state]"
              />
            </button>
          </li>
        </ul>
      </li>
    </ul>

    <section class="prods__activity" aria-labelledby="prods-activity">
      <h3 id="prods-activity" class="page__part">
        Activité récente <span class="prods__muted">toutes validations</span>
      </h3>
      <p v-if="view.activity.length === 0" class="page__muted">Aucune exécution pour l'instant.</p>
      <ul v-else class="prods__events">
        <li v-for="(a, i) in view.activity" :key="i" class="prods__event">
          <span class="prods__mark" :class="{ 'prods__mark--ko': a.failed }"
            ><span aria-hidden="true">{{ a.failed ? "✕" : "✓" }}</span
            ><span class="visually-hidden">{{ a.failed ? "en échec" : "réussie" }}</span></span
          >
          <div class="prods__event-text">
            <button type="button" class="prods__link" @click="openVersion(a.productId, a.version)">
              <strong>{{ a.product }}</strong> {{ a.versionNumber }}
            </button>
            <span class="prods__what"
              ><span>{{ a.text }}</span>
              <span class="prods__muted prods__when">{{ ago(a.at) }}</span></span
            >
          </div>
        </li>
      </ul>
    </section>
    <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>
  </template>
</template>

<style scoped>
.prods__name {
  font-size: var(--text-body-large);
}

.prods__open {
  margin-left: auto;
}

/* Une ligne par événement : son issue, la version, ce qui s'est passé, quand. À l'étroit, ce qui
   s'est passé vient sous la version. */
.prods__event {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  padding: 0.25rem 0;
}

.prods__event-text {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0 0.5rem;
  align-items: baseline;
  min-width: 0;
}

.prods__event-text > .prods__link {
  flex: 0 1 14rem;
}

.prods__what {
  display: flex;
  flex: 1 1 17rem;
  gap: 0.5rem;
  justify-content: space-between;
  align-items: baseline;
}

.prods__event + .prods__event {
  border-top: 1px solid var(--color-border);
}

.prods__mark {
  color: var(--color-success);
}

.prods__mark--ko {
  color: var(--color-danger);
}

.prods__muted {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.prods__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(15rem, 100%), 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prods__card,
.prods__activity {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.prods__card-head {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.prods__link {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-link);
  text-align: left;
  background: none;
  cursor: pointer;
}

.prods__link strong {
  color: var(--color-text);
}

.prods__link:hover {
  text-decoration: underline;
}

.prods__figures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  margin: 0;
}

.prods__figures div {
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-end;
}

.prods__figures dd {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.prods__figures dt {
  font-size: var(--text-caption);
  color: var(--color-muted);
}

.prods__alert {
  color: var(--color-danger);
}

.prods__versions,
.prods__events {
  display: grid;
  gap: 2px 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Les colonnes sont celles de la liste : un libellé de version, plus long qu'un numéro, les élargit
   toutes au lieu de recouvrir le taux de réussite. */
.prods__versions {
  grid-template-columns: minmax(2.5rem, auto) 1fr auto;
}

.prods__versions > li,
.prods__version {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
}

.prods__version {
  align-items: center;
  min-height: var(--control-sm);
  padding: 0 0.375rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-text);
  text-align: left;
  background: none;
  cursor: pointer;
}

.prods__version:hover {
  background: var(--tree-hover);
}

.prods__number {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  overflow-wrap: anywhere;
}

.prods__rate {
  color: var(--color-muted);
}

.prods__state {
  justify-self: end;
}

.prods__when {
  white-space: nowrap;
}
</style>
