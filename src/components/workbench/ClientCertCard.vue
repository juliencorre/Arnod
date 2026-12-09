<script setup lang="ts">
/**
 * Certificat client d'un environnement (docs/plan-v3.md, lot D, AU1 ; écran 3.4-d). Le projet ne
 * dit que les serveurs auxquels le présenter (R10) ; chacun importe le sien, gardé sur son poste
 * (R9). Tout passe par le store `clientCerts`.
 */
import { computed, nextTick, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useClientCertsStore } from "@/stores/clientCerts";
import { useToastStore } from "@/stores/toasts";

const props = defineProps<{ projectId: string; environment: string }>();

const certs = useClientCertsStore();
const toasts = useToastStore();
const guard = useGuard();
const ids = { title: useId(), domains: useId(), passphrase: useId(), error: useId() };

const cert = computed(() => certs.get(props.projectId, props.environment));
const installed = computed(() => cert.value?.installed);
/** Carte montrée : un certificat est attendu, ou importé sur ce poste. */
const shown = computed(
  () => (cert.value?.domains.length ?? 0) > 0 || installed.value !== undefined,
);
const domainsText = ref("");
/** Fichier choisi, en attente de sa phrase de passe. */
const pending = ref<string | null>(null);
const passphrase = ref("");
const error = ref("");
const passphraseInput = ref<HTMLInputElement | null>(null);

const pendingName = computed(() => pending.value?.split(/[\\/]/).pop() ?? "");

watch(
  () => [props.projectId, props.environment] as const,
  ([project, environment]) => {
    pending.value = null;
    guard(() => certs.load(project, environment));
  },
  { immediate: true },
);

watch(
  () => cert.value?.domains,
  (domains) => {
    domainsText.value = (domains ?? []).join(", ");
  },
  { immediate: true },
);

async function choose(): Promise<void> {
  const path = await certs.pick();
  if (path === null) return;
  pending.value = path;
  passphrase.value = "";
  error.value = "";
  await nextTick();
  passphraseInput.value?.focus();
}

async function confirmImport(): Promise<void> {
  if (pending.value === null) return;
  try {
    await certs.importFile(props.projectId, props.environment, pending.value, passphrase.value);
    pending.value = null;
    passphrase.value = "";
    error.value = "";
    toasts.show("Certificat importé sur ce poste.");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
}

function cancelImport(): void {
  pending.value = null;
  passphrase.value = "";
  error.value = "";
}

function saveDomains(): void {
  const domains = domainsText.value
    .split(/[\s,;]+/)
    .map((d) => d.trim())
    .filter((d) => d !== "");
  const same =
    domains.length === (cert.value?.domains.length ?? 0) &&
    domains.every((d, i) => d === cert.value?.domains[i]);
  if (same) return;
  guard(() => certs.setDomains(props.projectId, props.environment, domains));
}
</script>

<template>
  <section class="cert" :aria-labelledby="ids.title">
    <div class="cert__head">
      <h3 :id="ids.title" class="cert__title">Certificat client</h3>
      <span class="cert__sub">présenté aux serveurs qui le demandent</span>
    </div>

    <template v-if="shown || pending !== null">
      <div v-if="installed" class="cert__file">
        <span class="cert__kind" aria-hidden="true">PFX</span>
        <span class="cert__text">
          <span class="cert__name">{{ installed.fileName }}</span>
          <span class="cert__meta"
            >{{ installed.issuer }} · expire le {{ installed.notAfter }}</span
          >
        </span>
        <span class="cert__actions">
          <span class="cert__vault" title="jamais partagé">{{ cert?.vault }}</span>
          <BaseButton variant="link" @click="guard(choose)">Remplacer…</BaseButton>
        </span>
      </div>
      <div v-else-if="pending === null" class="cert__file cert__file--missing">
        <span class="cert__kind" aria-hidden="true">PFX</span>
        <span class="cert__text">
          <span class="cert__name">Aucun certificat sur ce poste</span>
          <span class="cert__meta">Ces serveurs en attendent un : importez le vôtre.</span>
        </span>
        <span class="cert__actions">
          <BaseButton variant="link" @click="guard(choose)">Importer…</BaseButton>
        </span>
      </div>

      <form v-if="pending !== null" class="cert__import" @submit.prevent="confirmImport">
        <label :for="ids.passphrase" class="cert__label">
          Phrase de passe de « {{ pendingName }} »
        </label>
        <input
          :id="ids.passphrase"
          ref="passphraseInput"
          v-model="passphrase"
          type="password"
          autocomplete="off"
          :aria-invalid="error !== ''"
          :aria-describedby="error !== '' ? ids.error : undefined"
          @keydown.escape.prevent="cancelImport"
        />
        <BaseButton type="submit">Importer</BaseButton>
        <BaseButton variant="link" @click="cancelImport">Annuler</BaseButton>
        <p v-if="error !== ''" :id="ids.error" class="cert__error" role="alert">{{ error }}</p>
      </form>

      <div class="cert__domains">
        <label :for="ids.domains">Serveurs :</label>
        <input
          :id="ids.domains"
          v-model="domainsText"
          type="text"
          spellcheck="false"
          autocomplete="off"
          placeholder="scoring.partenaire.fr, *.partenaire.fr"
          @change="saveDomains"
          @keydown.enter.prevent="saveDomains"
        />
      </div>
      <p class="cert__note">
        Gardé dans le {{ cert?.vault }} de ce poste, jamais envoyé : l'équipe voit qu'un certificat
        est attendu, chacun importe le sien.
      </p>
    </template>
    <BaseButton v-else class="cert__add" @click="guard(choose)">+ Certificat client…</BaseButton>
  </section>
</template>

<style scoped>
.cert {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
.cert__head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: baseline;
}
.cert__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}
.cert__sub,
.cert__meta,
.cert__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}
.cert__file {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.625rem 0.75rem;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
.cert__kind {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--control-lg);
  height: var(--control-lg);
  font-family: var(--editor-font);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-chip);
  border-radius: var(--radius-md);
}
.cert__text {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}
.cert__name {
  font-weight: 600;
}
.cert__actions {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin-left: auto;
}
.cert__vault {
  padding: 0.125rem 0.4375rem;
  font-family: var(--editor-font);
  font-size: var(--text-caption);
  color: var(--color-text);
  white-space: nowrap;
  background: var(--color-accent-soft);
  border-radius: var(--radius-pill);
}
.cert__import {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.cert__label {
  flex-basis: 100%;
}
.cert__error {
  flex-basis: 100%;
  margin: 0;
  color: var(--color-danger);
}
.cert__domains {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.cert__domains input {
  flex: 1;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0 0.375rem;
  font-family: var(--editor-font);
  font-size: var(--text-small);
  background-color: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
}
.cert__domains input:hover,
.cert__domains input:focus {
  background-color: var(--color-surface);
  border-color: var(--color-border-control);
}
.cert__note {
  margin: 0;
  line-height: 1.55;
}
.cert__add {
  align-self: flex-start;
}
</style>
