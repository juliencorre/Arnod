<script setup lang="ts">
/**
 * Liste « nom, valeur » en lecture seule (docs/plan-requete-allegee.md, R4 ; écrans 5.1-b ter,
 * 3.4-g, 4.7-a) : en-têtes reçus ou envoyés, valeurs d'un cas. Une ligne par valeur, un trait
 * dessous ; le nom est estompé, la valeur se lit d'abord. L'emplacement `value` présente la valeur
 * autrement (un bouton) ; celui par défaut ajoute une marque après elle (« gardé »).
 */
defineProps<{
  facts: readonly (readonly [name: string, value: string])[];
}>();
</script>

<template>
  <dl class="facts">
    <div v-for="([name, value], index) in facts" :key="index" class="facts__row">
      <dt class="facts__name">{{ name }}</dt>
      <dd class="facts__value">
        <slot name="value" :fact="{ name, value }" :index="index">{{ value }}</slot>
        {{ " " }}
        <slot :fact="{ name, value }" />
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.facts {
  margin: 0;
  font: var(--text-small) / 1.4 var(--font-mono);
}

.facts__row {
  display: grid;
  grid-template-columns: 8.5rem minmax(0, 1fr);
  gap: 0.625rem;
  padding: 0.3125rem 0;
  border-bottom: 1px solid var(--color-border);
}

.facts__name {
  overflow-wrap: anywhere;
  color: var(--color-muted);
}

.facts__value {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
