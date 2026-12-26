<script setup lang="ts">
/**
 * Page « Tableau de bord » d'un projet (docs/plan-v8.md, lot B), une seule par projet : des produits
 * (6.7-a) à un produit (6.7-b), à une version sur un environnement (6.5-b bis) et à ses échecs
 * (6.7-d). Sa barre dit le niveau montré et ramène à ceux d'au-dessus (docs/plan-meme-barre.md, MB1) ;
 * « Exporter », sous « ⋯ », écrit ce niveau en HTML ou en PDF.
 */
import { computed, onMounted, useId, watch } from "vue";

import DashboardFailures from "@/components/dashboard/DashboardFailures.vue";
import DashboardProduct from "@/components/dashboard/DashboardProduct.vue";
import DashboardProducts from "@/components/dashboard/DashboardProducts.vue";
import DashboardVersion from "@/components/dashboard/DashboardVersion.vue";
import BarFact from "@/components/ui/BarFact.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { STATE_LABELS } from "@/lib/dashboard";
import { countLabel } from "@/lib/format";
import { useDashboardStore, type DashboardLevel } from "@/stores/dashboard";
import type { DashboardFormat } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const titleId = useId();
const level = computed(() => dashboard.levelOf(props.projectId));

const products = computed(() => dashboard.productsOf(props.projectId));
const product = computed(() => dashboard.productOf(props.projectId));
const version = computed(() => dashboard.versionOf(props.projectId));

const menu: MenuItem[] = [
  {
    id: "export",
    label: "Exporter",
    children: [
      { id: "html", label: "HTML" },
      { id: "pdf", label: "PDF" },
    ],
  },
];

const title = computed(() => {
  switch (level.value.kind) {
    case "products":
      return "Tableau de bord";
    case "product":
      return product.value?.name ?? "";
    case "version":
      return version.value?.versionNumber ?? "";
    case "failures":
      return "Échecs";
  }
});

/** D'où l'on vient : le projet, puis chaque niveau au-dessus de celui montré. */
const crumbs = computed<PageCrumb[]>(() => {
  const l = level.value;
  if (l.kind === "products") return [pageCrumbs.ofProject(props.projectId)];
  const list: PageCrumb[] = [{ label: "Tableau de bord", open: to({ kind: "products" }) }];
  if (l.kind === "product") return list;
  list.push({
    label: version.value?.productName ?? "",
    open: to({ kind: "product", product: l.product }),
  });
  if (l.kind === "version") return list;
  const { product: id, version: number, environment } = l;
  list.push({
    label: version.value?.versionNumber ?? "",
    open: to({ kind: "version", product: id, version: number, environment }),
  });
  return list;
});

type Fact = { text: string; tone?: "ok" | "ko" };

const facts = computed<Fact[]>(() => {
  const l = level.value;
  if (l.kind === "products") {
    const n = products.value?.products.length;
    return n === undefined ? [] : [{ text: `${String(n)} produit${n > 1 ? "s" : ""}` }];
  }
  if (l.kind === "product") {
    const p = product.value;
    if (!p) return [];
    const versions = countLabel(p.versions.length, "version", "versions");
    const inForce = countLabel(p.requirements, "exigence en vigueur", "exigences en vigueur");
    return [{ text: `${versions} · ${inForce}` }];
  }
  const v = version.value;
  if (!v) return [];
  if (l.kind === "version") {
    const done = v.state === "validated" || v.state === "delivered";
    return [{ text: STATE_LABELS[v.state], tone: done ? "ok" : undefined }];
  }
  const failed = v.failures.length;
  return [
    failed === 0
      ? { text: "✓ Aucun échec", tone: "ok" }
      : { text: `✕ ${String(failed)} en échec`, tone: "ko" },
    ...(v.environment ? [{ text: v.environment }] : []),
  ];
});

function to(target: DashboardLevel): () => void {
  return () => {
    guard(() => dashboard.show(props.projectId, target));
  };
}

function chooseEnvironment(event: Event): void {
  const l = level.value;
  if (l.kind !== "version") return;
  to({ ...l, environment: (event.target as HTMLSelectElement).value })();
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
  <section class="page board" :aria-labelledby="titleId">
    <PageBar
      :title-id="titleId"
      :title="title"
      :crumbs="crumbs"
      :menu="menu"
      menu-label="Actions sur le tableau de bord"
      @menu="exportAs"
    >
      <template #facts>
        <BarFact v-for="f in facts" :key="f.text" v-bind="f" />
      </template>
      <template v-if="level.kind === 'version' && version && version.environments.length" #actions>
        <select
          class="board__env"
          aria-label="Environnement"
          :value="version.environment ?? ''"
          @change="chooseEnvironment"
        >
          <option v-for="env in version.environments" :key="env" :value="env">{{ env }}</option>
        </select>
      </template>
    </PageBar>

    <DashboardFailures v-if="level.kind === 'failures'" :project-id="projectId" />
    <div v-else class="page__body">
      <DashboardProducts v-if="level.kind === 'products'" :project-id="projectId" />
      <DashboardProduct v-else-if="level.kind === 'product'" :project-id="projectId" />
      <DashboardVersion v-else :project-id="projectId" />
    </div>
  </section>
</template>

<style scoped>
.board__env {
  flex: 0 1 auto;
  min-width: 6rem;
  max-width: 14rem;
}
</style>
