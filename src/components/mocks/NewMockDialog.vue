<script setup lang="ts">
/**
 * « Nouveau mock » (3.5-a) : contrat, port (libre ou pris), endpoints simulés d'après les
 * exemples du contrat, environnement qui pointe sur le mock. Le cœur propose (nom, port,
 * variable) et crée ; « Créer et démarrer » ouvre le mock en cours.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { endpointAnswer } from "@/lib/mocks";
import { IpcError, ipc } from "@/lib/ipc";
import { useContractsStore } from "@/stores/contracts";
import { useMocksStore } from "@/stores/mocks";
import type { MockProposal } from "@/types/ipc";

const mocks = useMocksStore();
const contracts = useContractsStore();
const ids = { contract: useId(), port: useId(), name: useId(), error: useId(), free: useId() };

const proposal = ref<MockProposal | null>(null);
const contract = ref<string>("");
const name = ref("");
const port = ref(0);
const portFree = ref(true);
const point = ref(true);
const busy = ref(false);
const error = ref<string | null>(null);

const open = computed(() => mocks.dialog !== null);
const projectId = computed(() => mocks.dialog?.projectId ?? "");
const choices = computed(() =>
  (contracts.lists[projectId.value] ?? []).filter((c) => c.error === null),
);
const url = computed(() =>
  proposal.value ? proposal.value.url.replace(/:\d+/, `:${String(port.value)}`) : "",
);

async function propose(path: string): Promise<void> {
  error.value = null;
  try {
    const next = await mocks.proposal(projectId.value, path);
    proposal.value = next;
    name.value = next.name;
    port.value = next.port;
    portFree.value = true;
    point.value = next.environment !== undefined;
  } catch (caught) {
    proposal.value = null;
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  }
}

watch(
  () => mocks.dialog,
  async (request) => {
    if (!request) return;
    proposal.value = null;
    if (!contracts.lists[request.projectId]) await contracts.sync(request.projectId);
    const first = request.contract ?? choices.value[0]?.path ?? "";
    contract.value = first;
    if (first !== "") await propose(first);
  },
  { immediate: true },
);

async function onContract(): Promise<void> {
  if (contract.value !== "") await propose(contract.value);
}

async function onPort(): Promise<void> {
  portFree.value = port.value > 0 && (await ipc.mockPortFree(port.value));
}

function close(): void {
  mocks.dialog = null;
}

async function submit(start: boolean): Promise<void> {
  const current = proposal.value;
  if (!current || busy.value) return;
  busy.value = true;
  error.value = null;
  try {
    await mocks.create(
      projectId.value,
      {
        name: name.value,
        contract: current.contract,
        port: port.value,
        environment: point.value ? (current.environment ?? null) : null,
        variable: point.value ? current.variable : null,
      },
      start,
    );
  } catch (caught) {
    error.value = caught instanceof IpcError ? caught.message : String(caught);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog
    :open="open"
    wide
    title="Nouveau mock"
    description="Un petit serveur local qui répond comme le service, d'après son contrat."
    @close="close"
  >
    <form id="new-mock" class="new-mock" novalidate @submit.prevent="submit(true)">
      <div class="new-mock__row">
        <div class="new-mock__field new-mock__field--wide">
          <label :for="ids.contract">Contrat</label>
          <select :id="ids.contract" v-model="contract" @change="onContract">
            <option v-for="c in choices" :key="c.path" :value="c.path">
              {{ c.version && !c.deduced ? `${c.name} · v${c.version}` : c.name }}
            </option>
          </select>
        </div>
        <div class="new-mock__field">
          <label :for="ids.port">Port</label>
          <div class="new-mock__port">
            <input
              :id="ids.port"
              v-model.number="port"
              type="number"
              min="1"
              max="65535"
              :aria-describedby="ids.free"
              @change="onPort"
            />
            <span :id="ids.free" :class="portFree ? 'new-mock__free' : 'new-mock__taken'">
              {{ portFree ? "libre" : "pris" }}
            </span>
          </div>
        </div>
      </div>
      <div class="new-mock__field">
        <label :for="ids.name">Nom</label>
        <input :id="ids.name" v-model="name" type="text" autocomplete="off" />
      </div>
      <template v-if="proposal">
        <p class="new-mock__label">
          Endpoints simulés · {{ proposal.endpoints.length }} / {{ proposal.endpoints.length }}
        </p>
        <ul class="new-mock__endpoints" aria-label="Endpoints simulés">
          <li v-for="e in proposal.endpoints" :key="e.key" class="new-mock__endpoint">
            <span class="new-mock__check" aria-hidden="true">✓</span>
            <span class="new-mock__method">{{ e.method }}</span>
            <span class="new-mock__path">{{ e.path }}</span>
            <span class="new-mock__answer">{{ endpointAnswer(e) }}</span>
          </li>
        </ul>
        <p class="new-mock__muted">
          Réponses tirées des exemples du contrat ; on ajoute des règles ensuite.
        </p>
        <label v-if="proposal.environment" class="new-mock__point">
          <input v-model="point" type="checkbox" />
          <span>
            Faire pointer l'environnement <strong>{{ proposal.environment }}</strong> vers ce mock
            <span class="new-mock__muted">({{ proposal.variable }} → {{ url }})</span> ;
            {{ proposal.environment }} le démarre aussi au lancement d'un test
          </span>
        </label>
      </template>
      <p v-if="error" :id="ids.error" class="new-mock__error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <BaseButton @click="close">Annuler</BaseButton>
      <BaseButton :disabled="busy || !proposal" @click="submit(false)">Créer</BaseButton>
      <BaseButton variant="primary" type="submit" form="new-mock" :disabled="busy || !proposal">
        Créer et démarrer
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
.new-mock {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.new-mock__row {
  display: flex;
  gap: 0.75rem;
}

.new-mock__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.new-mock__field--wide {
  flex: 1;
}

.new-mock__field label,
.new-mock__label {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-mock__port {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.new-mock__port input {
  width: 6rem;
}

.new-mock__free {
  font-size: var(--text-small);
  color: var(--color-success);
}

.new-mock__taken {
  font-size: var(--text-small);
  color: var(--color-danger);
}

.new-mock__endpoints {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.new-mock__endpoint {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-height: var(--control-md);
  padding: 0 0.75rem;
}

.new-mock__endpoint + .new-mock__endpoint {
  border-top: 1px solid var(--color-border);
}

.new-mock__check {
  color: var(--color-success);
}

.new-mock__method {
  width: 3.5rem;
  font: 600 var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.new-mock__path {
  flex: 1;
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.new-mock__answer,
.new-mock__muted {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.new-mock__muted {
  margin: 0;
}

.new-mock__point {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  background: var(--color-chip);
}

.new-mock__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
