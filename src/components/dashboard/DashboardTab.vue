<script setup lang="ts">
/**
 * Onglet « Tableau de bord » d'un projet (docs/plan-v8.md, lot B) : un seul par projet, le fil
 * d'Ariane mène des produits (6.7-a) à un produit (6.7-b), à une version sur un environnement
 * (6.5-b bis) et à ses échecs (6.7-d). « Exporter ▾ » écrit le niveau affiché en HTML ou en PDF.
 */
import { computed, onMounted, watch } from "vue";

import DashboardFailures from "@/components/dashboard/DashboardFailures.vue";
import DashboardProduct from "@/components/dashboard/DashboardProduct.vue";
import DashboardProducts from "@/components/dashboard/DashboardProducts.vue";
import DashboardVersion from "@/components/dashboard/DashboardVersion.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { useDashboardStore, type DashboardLevel } from "@/stores/dashboard";
import type { DashboardFormat } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const guard = useGuard();
const level = computed(() => dashboard.levelOf(props.projectId));

const exportItems: MenuItem[] = [
  { id: "html", label: "HTML" },
  { id: "pdf", label: "PDF" },
];

/** Nom du produit et numéro de version, lus dans la vue chargée. */
const names = computed(() => {
  const v = dashboard.versionOf(props.projectId);
  if (v) return { product: v.productName, version: v.versionNumber };
  const p = dashboard.productOf(props.projectId);
  return { product: p?.name ?? "", version: "" };
});

type Crumb = { label: string; to: DashboardLevel | null };

const crumbs = computed<Crumb[]>(() => {
  const l = level.value;
  const list: Crumb[] = [{ label: "Tableau de bord", to: { kind: "products" } }];
  if (l.kind === "products") return list;
  list.push({ label: names.value.product, to: { kind: "product", product: l.product } });
  if (l.kind === "product") return list;
  list.push({
    label: names.value.version,
    to: { kind: "version", product: l.product, version: l.version, environment: l.environment },
  });
  if (l.kind === "failures") list.push({ label: "Échecs", to: null });
  return list;
});

function go(to: DashboardLevel | null): void {
  if (to) guard(() => dashboard.show(props.projectId, to));
}

function exportAs(id: string): void {
  guard(() => dashboard.exportAs(props.projectId, id as DashboardFormat));
}

onMounted(() => {
  guard(() => dashboard.load(props.projectId));
});
watch(
  () => props.projectId,
  (id) => {
    guard(() => dashboard.load(id));
  },
);
</script>

<template>
  <div class="board">
    <header class="board__bar">
      <nav
        v-if="crumbs.length > 1"
        class="board__crumbs"
        aria-label="Fil d'Ariane du tableau de bord"
      >
        <template v-for="(c, i) in crumbs" :key="i">
          <span v-if="i > 0" class="board__sep" aria-hidden="true">/</span>
          <button v-if="i < crumbs.length - 1" type="button" class="board__crumb" @click="go(c.to)">
            {{ c.label }}
          </button>
          <span v-else class="board__here" aria-current="page">{{ c.label }}</span>
        </template>
      </nav>
      <span class="board__spacer" />
      <BaseMenu
        :items="exportItems"
        label="Exporter le tableau de bord"
        align="end"
        @select="exportAs"
      >
        <template #trigger="{ attrs }">
          <button type="button" class="board__export" v-bind="attrs">
            Exporter <span aria-hidden="true">▾</span>
          </button>
        </template>
      </BaseMenu>
    </header>

    <DashboardProducts v-if="level.kind === 'products'" :project-id="projectId" />
    <DashboardProduct v-else-if="level.kind === 'product'" :project-id="projectId" />
    <DashboardVersion v-else-if="level.kind === 'version'" :project-id="projectId" />
    <DashboardFailures v-else :project-id="projectId" />
  </div>
</template>

<style scoped>
.board {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.board__bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.board__crumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.board__crumb {
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.board__crumb:hover {
  color: var(--color-text);
  text-decoration: underline;
}

.board__here {
  color: var(--color-text);
}

.board__spacer {
  flex: 1;
}

.board__export {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.board__export:hover,
.board__export[aria-expanded="true"] {
  background-color: var(--color-chip);
}
</style>
