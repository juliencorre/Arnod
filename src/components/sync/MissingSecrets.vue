<script setup lang="ts">
/**
 * Après une récupération (`docs/plan-v2.md`, lot E, 7.1-e, SY8, R15) : les secrets ne voyagent
 * pas ; ceux que les environnements déclarent et qui manquent sur ce poste sont nommés, pour
 * chaque environnement concerné (S19). « Renseigner » ouvre la page des environnements sur le
 * premier nommé, curseur dans son premier secret vide ; les autres restent dans le bandeau.
 * « Plus tard » ferme jusqu'à un nouveau manque.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { useSyncStore } from "@/stores/sync";
import { useWorkbenchStore } from "@/stores/workbench";

const sync = useSyncStore();
const workbench = useWorkbenchStore();
const guard = useGuard();

const secrets = computed(() => sync.missing?.secrets ?? []);
const total = computed(() => secrets.value.reduce((n, entry) => n + entry.names.length, 0));

async function fill(): Promise<void> {
  const shown = sync.missing;
  const [first, ...rest] = shown?.secrets ?? [];
  if (!shown || !first) return;
  sync.missing = rest.length > 0 ? { projectId: shown.projectId, secrets: rest } : null;
  await workbench.openEnvironments(shown.projectId, first.environment, first.names[0] ?? null);
}
</script>

<template>
  <div v-if="secrets.length > 0" class="missing" role="alert">
    <div class="missing__text">
      <p class="missing__line">
        <strong>{{ countLabel(total, "secret", "secrets") }} à renseigner</strong>
        <template v-for="(entry, e) in secrets" :key="entry.environment"
          ><template v-if="e > 0"> ·</template> {{ entry.environment }} :
          <template v-for="(name, index) in entry.names" :key="name"
            ><code>{{ name }}</code
            >{{ index < entry.names.length - 1 ? ", " : "" }}</template
          ></template
        >
      </p>
      <p class="missing__note">
        Ils sont rangés dans le coffre du système et ne sont jamais envoyés.
      </p>
    </div>
    <BaseButton @click="guard(fill)">Renseigner</BaseButton>
    <BaseButton variant="link" @click="guard(() => sync.later())">Plus tard</BaseButton>
  </div>
</template>

<style scoped>
.missing {
  display: flex;
  flex: none;
  gap: 0.75rem;
  align-items: center;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-accent-soft);
}

.missing__text {
  flex: 1;
  min-width: 0;
}

.missing__line,
.missing__note {
  margin: 0;
}

.missing__line strong {
  margin-right: 0.5rem;
}

.missing__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.missing__line code {
  font-family: var(--editor-font);
}
</style>
