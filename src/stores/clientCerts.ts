/**
 * Certificat client de chaque environnement (docs/plan-v3.md, lot D, AU1, 3.4-d). Le cœur garde
 * le certificat sur le poste et son mot de passe au coffre (R9), écrit les serveurs dans le projet
 * (R10) ; ce store garde l'état d'affichage de la carte.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { ipc } from "@/lib/ipc";
import type { ClientCert } from "@/types/ipc";

function keyOf(projectId: string, environment: string): string {
  return `${projectId}\u0000${environment.toLowerCase()}`;
}

export const useClientCertsStore = defineStore("clientCerts", () => {
  const certs = ref<Record<string, ClientCert>>({});

  function remember(projectId: string, environment: string, cert: ClientCert): ClientCert {
    certs.value[keyOf(projectId, environment)] = cert;
    return cert;
  }

  function get(projectId: string, environment: string): ClientCert | undefined {
    return certs.value[keyOf(projectId, environment)];
  }

  async function load(projectId: string, environment: string): Promise<ClientCert> {
    return remember(projectId, environment, await ipc.environmentCert(projectId, environment));
  }

  /** Sélecteur natif d'un PFX ; `null` si l'utilisateur annule. */
  function pick(): Promise<string | null> {
    return ipc.environmentCertPick();
  }

  async function importFile(
    projectId: string,
    environment: string,
    path: string,
    passphrase: string,
  ): Promise<ClientCert> {
    const cert = await ipc.environmentCertImport(projectId, environment, path, passphrase);
    return remember(projectId, environment, cert);
  }

  async function remove(projectId: string, environment: string): Promise<ClientCert> {
    return remember(
      projectId,
      environment,
      await ipc.environmentCertRemove(projectId, environment),
    );
  }

  async function setDomains(
    projectId: string,
    environment: string,
    domains: string[],
  ): Promise<ClientCert> {
    const cert = await ipc.environmentCertDomains(projectId, environment, domains);
    return remember(projectId, environment, cert);
  }

  return { certs, get, load, pick, importFile, remove, setDomains };
});
