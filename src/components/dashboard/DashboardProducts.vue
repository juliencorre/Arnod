<script setup lang="ts">
/**
 * Tableau de bord des produits (6.7-a, TB1) : une carte par produit (réussite et couverture de
 * la version en cours, exigences critiques sans test, ses versions) et l'activité récente de
 * toutes les validations. Un clic sur un produit ouvre ses versions (6.7-b), sur une version son
 * détail (6.5-b bis).
 */
import { computed } from "vue";

import { useGuard } from "@/composables/useGuard";
import { ago, criticalText, percentText, STATE_LABELS } from "@/lib/dashboard";
import { useCatalogStore } from "@/stores/catalog";
import { useDashboardStore } from "@/stores/dashboard";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const catalog = useCatalogStore();
const guard = useGuard();
const view = computed(() => dashboard.productsOf(props.projectId));
const projectName = computed(() => catalog.projectById(props.projectId)?.name ?? "");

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
    <div class="prods__head">
      <h2 class="prods__title">Tableau de bord</h2>
      <span class="prods__muted">
        {{ projectName }} · {{ view.products.length }}
        {{ view.products.length > 1 ? "produits" : "produit" }}
      </span>
    </div>
    <p v-if="view.products.length === 0" class="prods__muted">
      Aucun produit pour l'instant : déclarez-en un dans « Produits et versions ».
    </p>
    <div class="prods__body">
      <ul class="prods__cards" aria-label="Produits">
        <li v-for="p in view.products" :key="p.id" class="prods__card">
          <div class="prods__card-head">
            <strong>{{ p.name }}</strong>
            <span class="prods__muted">{{ p.requirements }} exigences</span>
            <span class="prods__spacer" />
            <button
              type="button"
              class="prods__link"
              :aria-label="`Voir les versions de ${p.name}`"
              @click="openProduct(p.id)"
            >
              Voir ›
            </button>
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
                <span class="prods__state" :class="`prods__state--${v.state}`">
                  {{ STATE_LABELS[v.state] }}
                </span>
              </button>
            </li>
          </ul>
        </li>
      </ul>

      <section class="prods__activity" aria-labelledby="prods-activity">
        <h3 id="prods-activity" class="prods__subtitle">
          Activité récente <span class="prods__muted">toutes validations</span>
        </h3>
        <p v-if="view.activity.length === 0" class="prods__muted">
          Aucune exécution pour l'instant.
        </p>
        <ul v-else class="prods__events">
          <li v-for="(a, i) in view.activity" :key="i" class="prods__event">
            <span class="prods__dot" :class="{ 'prods__dot--ko': a.failed }" aria-hidden="true" />
            <div class="prods__event-text">
              <button
                type="button"
                class="prods__link"
                @click="openVersion(a.productId, a.version)"
              >
                <strong>{{ a.product }}</strong> {{ a.versionNumber }}
              </button>
              <span>{{ a.text }}</span>
            </div>
            <span class="prods__muted prods__when">{{ ago(a.at) }}</span>
          </li>
        </ul>
      </section>
    </div>
    <p v-for="p in view.problems" :key="p" class="prods__problem" role="alert">{{ p }}</p>
  </template>
</template>

<style scoped>
.prods__head {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
}

.prods__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.prods__muted {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.prods__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
  gap: 1.25rem;
  align-items: start;
}

.prods__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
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

.prods__spacer {
  flex: 1;
}

.prods__link {
  min-height: 1.5rem;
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
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prods__version {
  display: grid;
  grid-template-columns: 3rem 1fr auto;
  align-items: center;
  width: 100%;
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
}

.prods__rate {
  color: var(--color-muted);
}

.prods__state {
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.prods__state--inProgress {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.prods__state--validated,
.prods__state--delivered {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.prods__subtitle {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.prods__event {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: start;
  gap: 0.5rem;
  padding: 0.25rem 0;
}

.prods__event-text {
  display: flex;
  flex-direction: column;
}

.prods__dot {
  width: 0.5rem;
  height: 0.5rem;
  margin-top: 0.4rem;
  border-radius: var(--radius-pill);
  background-color: var(--color-success);
}

.prods__dot--ko {
  background-color: var(--color-danger);
}

.prods__when {
  white-space: nowrap;
}

.prods__problem {
  margin: 0;
  color: var(--color-danger);
}

@media (width < 60rem) {
  .prods__body {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
