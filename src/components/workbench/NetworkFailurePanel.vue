<script setup lang="ts">
/**
 * Échec réseau expliqué (5.1-i), à la place de la réponse : la cause en clair, ce qui
 * n'est pas parti, les faits utiles (serveur, autorité, validité, empreinte, proxy, délai) et ce
 * qu'on peut faire (lot H, docs/plan-mvp-h-reseau-auth.md, R5 à R7).
 *
 * Étude des parcours (E7, X5) : « Faire confiance » ajoute l'autorité d'un clic, puisque son sujet,
 * sa validité et son empreinte sont montrés juste au-dessus ; la vérification TLS n'est jamais
 * coupée. Une décision de sécurité ne déclenche pas d'envoi : la notification propose
 * « Renvoyer ». « Réessayer » renvoie la requête après tout échec réseau.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { formatDuration } from "@/lib/format";
import { useNetworkStore } from "@/stores/network";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { NetworkFailure } from "@/types/ipc";

const props = defineProps<{ failure: NetworkFailure; editorKey: string }>();

const network = useNetworkStore();
const toasts = useToastStore();
const workbench = useWorkbenchStore();
const guard = useGuard();

/** Empreinte abrégée comme la maquette : 4 premiers octets, puis les 2 derniers. */
function short(fingerprint: string): string {
  const parts = fingerprint.split(":");
  return parts.length <= 6
    ? fingerprint
    : `${parts.slice(0, 4).join(":")}:…:${parts.slice(-2).join(":")}`;
}

interface Fact {
  label: string;
  value: string;
  /** Valeur complète, en infobulle (empreinte abrégée). */
  full?: string;
}

const facts = computed<Fact[]>(() => {
  const f = props.failure;
  const rows: Fact[] = [{ label: "Serveur", value: f.port ? `${f.host}:${f.port}` : f.host }];
  const cert = f.certificate;
  if (cert) {
    rows.push({ label: "Délivré par", value: cert.server.issuer });
    rows.push({
      label: "Valide",
      value: `du ${cert.server.notBefore} au ${cert.server.notAfter}`,
    });
    if (cert.problem === "wrongName" && cert.server.names.length > 0) {
      rows.push({ label: "Noms couverts", value: cert.server.names.join(", ") });
    }
    rows.push({
      label: "Empreinte SHA-256",
      value: short(cert.server.fingerprint),
      full: cert.server.fingerprint,
    });
  }
  if (f.proxy) rows.push({ label: "Proxy", value: f.proxy });
  else if (f.cause === "dns") rows.push({ label: "Proxy", value: "aucun (connexion directe)" });
  if (f.cause === "unreachable") {
    rows.push({ label: "Délai de connexion", value: formatDuration(f.connectTimeoutMs) });
  }
  return rows;
});

const trustable = computed(() => props.failure.certificate?.authority ?? null);
/**
 * L'autorité n'est pas le certificat du serveur (chaîne présentée) : sa validité et son empreinte
 * sont montrées dans la carte, avant « Faire confiance ».
 */
const distinctAuthority = computed(
  () =>
    trustable.value !== null &&
    trustable.value.fingerprint !== props.failure.certificate?.server.fingerprint,
);
const proxyCause = computed(() => ["proxy", "proxyAuth"].includes(props.failure.cause));

function retry(): Promise<void> {
  return workbench.send(props.editorKey);
}

/** « Faire confiance » : l'autorité montrée rejoint celles du poste ; « Renvoyer » suit (X5). */
async function trust(): Promise<void> {
  const authority = trustable.value;
  if (!authority) return;
  network.proposeAuthority(authority);
  await network.trustPending();
  const key = props.editorKey;
  toasts.show(`✓ « ${authority.subject} » ajoutée aux autorités de ce poste.`, {
    action: { label: "Renvoyer", run: () => workbench.send(key) },
  });
}

function openPreferences(): void {
  network.openPreferences().catch(toasts.showError);
}
</script>

<template>
  <div class="net-failure" role="alert">
    <p class="net-failure__title">{{ failure.title }}</p>
    <p v-if="failure.explanation" class="net-failure__explanation">{{ failure.explanation }}</p>
    <dl class="net-failure__facts">
      <template v-for="fact in facts" :key="fact.label">
        <dt>{{ fact.label }}</dt>
        <dd :title="fact.full">{{ fact.value }}</dd>
      </template>
    </dl>
    <template v-if="trustable">
      <p class="net-failure__ask">Que voulez-vous faire ?</p>
      <div class="net-failure__action" role="group" :aria-label="`Autorité ${trustable.subject}`">
        <p class="net-failure__action-title">
          Faire confiance à « {{ trustable.subject }} »
          <span class="net-failure__tag">Recommandé</span>
        </p>
        <dl v-if="distinctAuthority" class="net-failure__facts net-failure__facts--authority">
          <dt>Valide</dt>
          <dd>du {{ trustable.notBefore }} au {{ trustable.notAfter }}</dd>
          <dt>Empreinte SHA-256</dt>
          <dd>{{ trustable.fingerprint }}</dd>
        </dl>
        <p class="net-failure__action-hint">
          Comparez l'empreinte avec votre équipe : l'autorité vaudra pour tout ce poste. Rien n'est
          renvoyé sans vous.
        </p>
        <p class="net-failure__action-button">
          <BaseButton
            :aria-label="`Faire confiance à « ${trustable.subject} »`"
            @click="guard(trust)"
          >
            Faire confiance
          </BaseButton>
        </p>
      </div>
    </template>
    <p class="net-failure__links">
      <button type="button" class="net-failure__retry" @click="guard(retry)">Réessayer</button>
      <button type="button" class="net-failure__settings" @click="openPreferences">
        {{ proxyCause ? "Vérifier le proxy…" : "Réseau et certificats…" }}
      </button>
    </p>
  </div>
</template>

<style scoped>
.net-failure {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.net-failure__title {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.net-failure__explanation {
  margin: -0.25rem 0 0;
  color: var(--color-muted);
}

.net-failure__facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.375rem 1.5rem;
  margin: 0;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: var(--text-small) var(--font-mono);
}

.net-failure__facts dt {
  color: var(--color-muted);
}

.net-failure__facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

/* Validité et empreinte de l'autorité, quand elle n'est pas le certificat du serveur. */
.net-failure__facts--authority {
  padding: 0.5rem 0.625rem;
  background: var(--color-surface);
}

.net-failure__ask {
  margin: 0.25rem 0 0;
  font-weight: 600;
}

.net-failure__action {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-text);
  border-radius: var(--radius-lg);
}

.net-failure__action p {
  margin: 0;
}

.net-failure__action-title {
  font-weight: 600;
}

.net-failure__action-hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.net-failure__action-button {
  margin-top: 0.25rem;
}

.net-failure__tag {
  margin-left: 0.375rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-link);
  background: var(--color-accent-soft);
}

/* « Réessayer » en lien d'action, « Réseau et certificats… » en lien secondaire (5.1-i). */
.net-failure__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
  align-items: center;
  margin: 0.25rem 0 0;
}

.net-failure__retry,
.net-failure__settings {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.net-failure__retry {
  font-weight: 600;
  color: var(--color-link);
}

.net-failure__settings {
  color: var(--color-muted);
  text-decoration: underline;
}

.net-failure__retry:hover {
  text-decoration: underline;
}

.net-failure__settings:hover {
  color: var(--color-text);
}

.net-failure__retry:focus-visible,
.net-failure__settings:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
