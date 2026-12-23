<script setup lang="ts">
/**
 * « Service » et « Opération » d'une étape (docs/plan-test-une-page.md, PT7 ; 4.3-b quater, 4.3-f) :
 * la requête de l'étape reprend celle d'une opération d'un contrat du projet, sans lui être liée.
 * Une étape SOAP choisit parmi les contrats WSDL et montre les siens.
 */
import { computed, ref, useId, watch } from "vue";

import { useGuard } from "@/composables/useGuard";
import { stepServices } from "@/lib/flow";
import { useContractsStore } from "@/stores/contracts";
import { useFlowsStore } from "@/stores/flows";
import type { ContractSummary, SoapSpec } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  /** Chemin du test. */
  test: string;
  /** Identifiant de l'étape. */
  step: string;
  /** Réglages d'une étape SOAP. */
  soap?: SoapSpec;
}>();
/** L'étape a reçu la requête de l'opération. */
const emit = defineEmits<{ filled: [] }>();

const contracts = useContractsStore();
const flows = useFlowsStore();
const guard = useGuard();
const uid = useId();

watch(
  () => props.projectId,
  (project) => {
    if (!contracts.lists[project]) void contracts.loadList(project).catch(() => undefined);
  },
  { immediate: true },
);

const services = computed(() =>
  stepServices(contracts.lists[props.projectId], props.soap !== undefined),
);

/** Service qu'on vient de choisir, avant son opération ; sinon celui de l'étape. */
const picked = ref<string | null>(null);
const service = computed({
  get: () => picked.value ?? props.soap?.service ?? "",
  set: (path: string) => {
    picked.value = path;
  },
});
const operations = computed(
  () =>
    services.value
      .find((c) => c.path === service.value)
      ?.resources.flatMap((r) => r.operations)
      .filter((o) => o.supported) ?? [],
);
/** L'opération de l'étape, tant que son service n'a pas changé. */
const operation = computed(() =>
  props.soap && service.value === props.soap.service ? props.soap.operation : "",
);

function label(contract: ContractSummary): string {
  return contract.deduced || contract.version === ""
    ? contract.name
    : `${contract.name} v${contract.version}`;
}

function choose(key: string): void {
  const contract = service.value;
  if (key === "" || contract === "") return;
  guard(async () => {
    await flows.fromOperation(props.projectId, props.test, props.step, contract, key);
    picked.value = null;
    emit("filled");
  });
}
</script>

<template>
  <div v-if="services.length > 0" class="operation">
    <label :for="`${uid}-service`" class="operation__label">Service</label>
    <select :id="`${uid}-service`" v-model="service" class="operation__select">
      <option value="">Choisir un contrat…</option>
      <option v-for="c in services" :key="c.path" :value="c.path">{{ label(c) }}</option>
    </select>
    <label :for="`${uid}-operation`" class="operation__label">Opération</label>
    <select
      :id="`${uid}-operation`"
      class="operation__select"
      :value="operation"
      :disabled="service === ''"
      @change="choose(($event.target as HTMLSelectElement).value)"
    >
      <option value="">{{ service === "" ? "après le service" : "Choisir une opération…" }}</option>
      <option v-for="o in operations" :key="o.key" :value="o.key">
        {{ o.summary ? `${o.key} · ${o.summary}` : o.key }}
      </option>
    </select>
  </div>
  <p v-else-if="soap?.operation === ''" class="operation__none">
    Aucun contrat WSDL dans le projet : ajoutez-en un, ou écrivez l'enveloppe.
  </p>
</template>

<style scoped>
.operation {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem 0.5rem;
  align-items: center;
}

.operation__label {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.operation__select {
  flex: 1 1 9rem;
  min-width: 0;
  min-height: var(--control-sm);
}

.operation__select:disabled {
  color: var(--color-muted);
}

.operation__none {
  margin: 0;
  color: var(--color-muted);
}
</style>
