<script setup lang="ts">
/**
 * Réglages d'un endpoint (EP7) : délai, redirections, encodage. « Hérité » reprend le réglage
 * du dossier, puis de la collection, puis le défaut d'Arnod (R3) ; sa valeur est affichée.
 */
import { computed } from "vue";

import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import type { RequestSettings, ResolvedSettings } from "@/types/ipc";

const props = defineProps<{ inherited: ResolvedSettings }>();
const settings = defineModel<RequestSettings>({ required: true });

type Key = keyof RequestSettings;

interface Row {
  key: Key;
  label: string;
  hint: string;
  options: { value: number | boolean | null; label: string; title?: string }[];
}

/** Choix « Hérité » d'un réglage, avec la valeur qu'il prend. */
function inheritedChoice(value: string): Row["options"][number] {
  return {
    value: null,
    label: `Hérité · ${value}`,
    title: "Le réglage du dossier, sinon celui du projet",
  };
}

function seconds(ms: number): string {
  return ms === 0 ? "aucun" : `${String(Math.round(ms / 100) / 10).replace(".", ",")} s`;
}

function yesNo(value: boolean): string {
  return value ? "oui" : "non";
}

/** Une valeur propre absente des choix proposés est ajoutée, pour rester visible. */
function withCurrent(
  options: Row["options"],
  current: number | boolean | null,
  label: (value: number) => string,
): Row["options"] {
  if (typeof current === "number" && !options.some((o) => o.value === current)) {
    return [...options, { value: current, label: label(current) }];
  }
  return options;
}

const rows = computed<Row[]>(() => {
  const s = settings.value;
  const i = props.inherited;
  return [
    {
      key: "timeoutMs",
      label: "Délai maximal",
      hint: "Au-delà, la requête échoue.",
      options: withCurrent(
        [
          inheritedChoice(seconds(i.timeoutMs)),
          { value: 5000, label: "5 s" },
          { value: 10000, label: "10 s" },
          { value: 60000, label: "60 s" },
          { value: 0, label: "Aucun" },
        ],
        s.timeoutMs,
        seconds,
      ),
    },
    {
      key: "followRedirects",
      label: "Suivre les redirections",
      hint: "Codes 301, 302, 307, 308.",
      options: [
        inheritedChoice(yesNo(i.followRedirects)),
        { value: true, label: "Oui" },
        { value: false, label: "Non" },
      ],
    },
    {
      key: "maxRedirects",
      label: "Redirections au plus",
      hint: "Évite les boucles.",
      options: withCurrent(
        [
          inheritedChoice(String(i.maxRedirects)),
          { value: 1, label: "1" },
          { value: 3, label: "3" },
          { value: 10, label: "10" },
        ],
        s.maxRedirects,
        String,
      ),
    },
    {
      key: "encodeUrl",
      label: "Encoder l'adresse",
      hint: "Espaces et accents dans le chemin et les paramètres.",
      options: [
        inheritedChoice(yesNo(i.encodeUrl)),
        { value: true, label: "Oui" },
        { value: false, label: "Non" },
      ],
    },
  ];
});

function choose({ key, options }: Row, id: string): void {
  const value = options.find((option) => String(option.value) === id)?.value ?? null;
  const current = settings.value;
  if (key === "followRedirects" || key === "encodeUrl") {
    current[key] = typeof value === "boolean" ? value : null;
  } else {
    current[key] = typeof value === "number" ? value : null;
  }
}
</script>

<template>
  <div class="settings">
    <div v-for="row in rows" :key="row.key" class="setting">
      <div class="setting__text">
        <span class="setting__label">{{ row.label }}</span>
        <span class="setting__hint">{{ row.hint }}</span>
      </div>
      <SegmentedControl
        :data-setting="row.key"
        :label="row.label"
        :model-value="String(settings[row.key])"
        :options="row.options.map((option) => ({ ...option, id: String(option.value) }))"
        @update:model-value="(id) => choose(row, id)"
      />
    </div>
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.setting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--color-border);
}

.setting__text {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.setting__label {
  font-size: var(--text-body);
  font-weight: 600;
}

.setting__hint {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
