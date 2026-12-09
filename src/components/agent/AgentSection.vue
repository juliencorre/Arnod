<script setup lang="ts">
/**
 * Préférences › Agent (4.10-e, AG4) : clé de l'API Anthropic rangée au coffre du poste (jamais
 * montrée, seulement son début et sa fin), modèle et effort. Tout s'enregistre seul ; la clé à sa
 * sortie du champ. « Vérifier la clé » interroge l'API sans rien facturer.
 */
import { computed, onMounted, ref, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { EFFORT_LABELS } from "@/lib/agent";
import { IpcError } from "@/lib/ipc";
import { useAgentStore } from "@/stores/agent";
import { useToastStore } from "@/stores/toasts";
import type { AgentEffort } from "@/types/ipc";

const agent = useAgentStore();
const toasts = useToastStore();
const ids = { key: useId(), model: useId(), effort: useId(), keyNote: useId() };

const key = ref("");
const checking = ref(false);
const checked = ref<{ ok: boolean; text: string } | null>(null);

const view = computed(() => agent.view);
const EFFORTS = Object.keys(EFFORT_LABELS) as AgentEffort[];

onMounted(() => {
  agent.load().catch(toasts.showError);
});

const keyNote = computed(() => {
  const v = view.value;
  if (!v) return "";
  if (v.key === "vault") return `${v.keyHint} · au coffre du poste`;
  if (v.key === "session")
    return `${v.keyHint} · gardée pour la session : le coffre est indisponible`;
  return "Aucune clé sur ce poste.";
});

async function saveKey(): Promise<void> {
  const v = view.value;
  const typed = key.value.trim();
  if (!v || typed === "") return;
  try {
    await agent.save(v.prefs, typed);
    key.value = "";
    checked.value = null;
  } catch (caught) {
    toasts.showError(caught);
  }
}

async function savePrefs(model: string, effort: AgentEffort): Promise<void> {
  try {
    await agent.save({ model, effort }, null);
  } catch (caught) {
    toasts.showError(caught);
  }
}

async function check(): Promise<void> {
  checking.value = true;
  checked.value = null;
  try {
    await agent.check(key.value.trim() === "" ? null : key.value.trim());
    checked.value = { ok: true, text: "Clé valide" };
  } catch (caught) {
    checked.value = {
      ok: false,
      text: caught instanceof IpcError ? caught.message : String(caught),
    };
  } finally {
    checking.value = false;
  }
}

async function forget(): Promise<void> {
  try {
    await agent.forgetKey();
    checked.value = null;
  } catch (caught) {
    toasts.showError(caught);
  }
}
</script>

<template>
  <section class="agent" aria-labelledby="agent-title">
    <h3 id="agent-title" class="agent__title">Agent</h3>
    <p class="agent__hint">
      L'agent propose des tests et analyse les échecs avec Claude. Rien ne part sans votre action ;
      un secret n'est jamais envoyé.
    </p>
    <template v-if="view">
      <div class="agent__field">
        <label :for="ids.key">Clé de l'API Anthropic</label>
        <input
          :id="ids.key"
          v-model="key"
          type="password"
          autocomplete="off"
          spellcheck="false"
          :placeholder="view.key === 'missing' ? 'sk-ant-…' : 'Remplacer la clé…'"
          :aria-describedby="ids.keyNote"
          @change="saveKey"
        />
        <span :id="ids.keyNote" class="agent__note">
          {{ keyNote }}
          <BaseButton v-if="view.key !== 'missing'" variant="link" @click="forget"
            >Oublier la clé</BaseButton
          >
        </span>
      </div>
      <div class="agent__row">
        <div class="agent__field">
          <label :for="ids.model">Modèle</label>
          <select
            :id="ids.model"
            :value="view.prefs.model"
            @change="savePrefs(($event.target as HTMLSelectElement).value, view.prefs.effort)"
          >
            <option v-for="m in view.models" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </div>
        <div class="agent__field">
          <label :for="ids.effort">Effort</label>
          <select
            :id="ids.effort"
            :value="view.prefs.effort"
            @change="
              savePrefs(view.prefs.model, ($event.target as HTMLSelectElement).value as AgentEffort)
            "
          >
            <option v-for="e in EFFORTS" :key="e" :value="e">{{ EFFORT_LABELS[e] }}</option>
          </select>
        </div>
      </div>
      <div class="agent__check">
        <BaseButton
          :disabled="checking || (view.key === 'missing' && key.trim() === '')"
          @click="check"
        >
          Vérifier la clé
        </BaseButton>
        <span v-if="checking" role="status" class="agent__note">Vérification…</span>
        <span v-else-if="checked" role="status" :class="checked.ok ? 'agent__ok' : 'agent__ko'"
          ><span aria-hidden="true">{{ checked.ok ? "✓" : "✕" }}</span> {{ checked.text }}</span
        >
      </div>
      <p class="agent__note">Chaque demande est facturée sur le compte de la clé.</p>
    </template>
  </section>
</template>

<style scoped>
.agent {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.agent__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.agent__hint {
  margin: 0;
  color: var(--color-muted);
  line-height: 1.5;
}

.agent__row {
  display: flex;
  gap: 0.75rem;
}

.agent__field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 12rem;
}

.agent__field label {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.agent__field input {
  box-sizing: border-box;
  width: 100%;
  max-width: 28rem;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
}

.agent__field input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.agent__note {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.agent__check {
  display: flex;
  gap: 0.625rem;
  align-items: center;
}

.agent__ok {
  font-weight: 600;
  color: var(--color-success);
}

.agent__ko {
  color: var(--color-danger);
}
</style>
