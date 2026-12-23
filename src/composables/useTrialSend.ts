/**
 * Essai sans projet (docs/plan-accueil-non-classes.md, A1 à A5) : envoyé, il est gardé dans « Non
 * classés » et s'ouvre. Partagé par « Essayer une étape » de l'accueil d'Arnod et par le champ à
 * coller de l'accueil de « Non classés » (docs/plan-accueil-du-projet.md, PA8).
 */
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useNavigationStore } from "@/stores/navigation";
import { useStepsStore } from "@/stores/steps";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { CurlImport } from "@/types/ipc";

/** `nature`, son champ principal et son formulaire ; la commande cURL collée, s'il y en a une. */
type TrialSend = (
  nature: string,
  subject: string,
  values: Record<string, string>,
  curl: CurlImport | null,
) => Promise<void>;

export function useTrialSend(): TrialSend {
  const steps = useStepsStore();
  const catalog = useCatalogStore();
  const contracts = useContractsStore();
  const navigation = useNavigationStore();
  const workbench = useWorkbenchStore();
  const toasts = useToastStore();

  return async (nature, subject, values, curl) => {
    const secrets = Object.fromEntries(
      (curl?.secrets ?? []).map((secret) => [secret.name, secret.value]),
    );
    const result = await steps.send(nature, subject, values, secrets);
    // L'instantané d'abord : « Non classés » existe avant d'être ouvert.
    catalog.apply(result.snapshot);
    // « Non classés » déjà affiché : l'essai paraît sous le contrat déduit (RC8).
    await contracts.sync(result.projectId);
    navigation.showProject(result.projectId, null);
    await workbench.openRequest(result.projectId, result.path);
    toasts.show("✓ Essai gardé dans « Non classés »");
  };
}
