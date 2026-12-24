import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import type {
  Detection,
  StepCatalog,
  StepCheck,
  StepNature,
  StepRunResult,
  TrialResult,
  UiRecording,
} from "@/types/ipc";

/**
 * Catalogue des natures d'étape et essais sans projet
 * (docs/plan-accueil-non-classes.md). Le cœur lit les définitions, reconnaît ce
 * que l'on colle, vérifie les valeurs et enregistre l'essai dans « Non classés » ;
 * ce store ne fait que relayer. V6 lot A (`docs/plan-v6.md`) : le catalogue vu depuis un
 * projet (`byProject` : épinglage, mises à jour), nouveautés, « Vérifier maintenant ».
 */
export const useStepsStore = defineStore("steps", () => {
  const catalog = ref<StepCatalog | null>(null);
  /** Catalogue vu depuis chaque projet (natures du projet, épinglage). */
  const byProject = ref<Record<string, StepCatalog>>({});
  /** Nouveautés vues pendant cette session (la palette Ctrl+K ne les annonce plus). */
  const seen = ref(false);
  const natures = computed<StepNature[]>(() => catalog.value?.natures ?? []);
  /** Natures qui s'essaient depuis l'accueil. */
  const trialNatures = computed<StepNature[]>(() => natures.value.filter((n) => n.trial));
  /** Nombre de nouveautés annoncées par la commande « Catalogue des étapes » (4.4-a). */
  const news = computed(() => (seen.value ? 0 : natures.value.filter((n) => n.new).length));
  /** Envoi d'essai en cours, pour l'annuler. */
  const sendingId = ref<string | null>(null);

  /** Charge le catalogue une seule fois. */
  async function load(): Promise<void> {
    catalog.value ??= await ipc.stepsCatalog();
  }

  /** Catalogue vu depuis `project` (relu à chaque appel) ; sans projet, le catalogue du poste. */
  async function loadFor(project: string | null): Promise<StepCatalog> {
    const result = await ipc.stepsCatalog(project);
    if (project === null) catalog.value = result;
    else byProject.value = { ...byProject.value, [project]: result };
    catalog.value ??= result;
    return result;
  }

  /** Catalogue vu depuis `project`, déjà chargé ; sinon celui du poste. */
  function viewOf(project: string | null): StepCatalog | null {
    return (project === null ? null : byProject.value[project]) ?? catalog.value;
  }

  /** Épingle `nature` dans le projet à `version`, ou la retire (`null`) (CA2). */
  async function pin(project: string, natureId: string, version: string | null): Promise<void> {
    const result = await ipc.stepsPin(project, natureId, version);
    byProject.value = { ...byProject.value, [project]: result };
  }

  /** « Vérifier maintenant » (CA3) : relit le catalogue si un index plus récent est en service. */
  async function check(project: string | null): Promise<StepCheck> {
    const result = await ipc.stepsCheck();
    await loadFor(null);
    if (project !== null) await loadFor(project);
    return result;
  }

  /** Les nouveautés sont vues : la palette ne les annonce plus (4.4-a). */
  async function markSeen(): Promise<void> {
    if (seen.value || natures.value.every((n) => !n.new)) return;
    seen.value = true;
    await ipc.stepsSeen();
  }

  function nature(id: string | null): StepNature | null {
    return natures.value.find((n) => n.id === id) ?? null;
  }

  function detect(input: string): Promise<Detection | null> {
    return ipc.stepsDetect(input);
  }

  /**
   * Envoie l'essai ; enregistré dans « Non classés » seulement s'il reçoit une réponse (R12).
   * `secrets` : ceux d'une commande cURL collée, gardés au coffre par le cœur.
   */
  async function send(
    natureId: string,
    subject: string,
    values: Record<string, string>,
    secrets: Record<string, string> = {},
  ): Promise<TrialResult> {
    const execId = crypto.randomUUID();
    sendingId.value = execId;
    try {
      return await ipc.trialSend(execId, natureId, subject, values, secrets);
    } finally {
      sendingId.value = null;
    }
  }

  /**
   * « Exécuter » une nature du catalogue (V6 lot B, 2.1-a ter) : son module joue l'étape, le
   * résultat revient tel quel (rien n'est gardé ; le délai de la nature borne l'attente).
   */
  function run(
    natureId: string,
    subject: string,
    values: Record<string, string>,
  ): Promise<StepRunResult> {
    return ipc.stepsRun(natureId, subject, values);
  }

  async function cancel(): Promise<void> {
    if (sendingId.value !== null) await ipc.requestCancel(sendingId.value);
  }

  /** Captures IHM déjà lues (`projet/fichier` → adresse `data:`), le temps de la session. */
  const captures = new Map<string, string>();

  /** Capture d'une action IHM (V6 lot C, 4.3-i), gardée sur le poste ; relue une fois. */
  async function capture(project: string, file: string): Promise<string> {
    const key = `${project}/${file}`;
    const known = captures.get(key);
    if (known !== undefined) return known;
    const url = await ipc.uiCapture(project, file);
    captures.set(key, url);
    return url;
  }

  /**
   * Enregistrement IHM en cours (V6 lot D1, IH3) : l'étape visée, le navigateur et les gestes
   * reçus jusqu'ici. Le cœur ouvre le navigateur et relève les gestes ; ici, on ne fait que
   * suivre.
   */
  const recording = ref<{ stepId: string; browser: string; live: UiRecording } | null>(null);
  let stopListening: (() => void) | null = null;

  function currentRecording(): typeof recording.value {
    return recording.value;
  }

  async function startRecording(stepId: string, url: string): Promise<void> {
    if (recording.value !== null) await stopRecording();
    recording.value = {
      stepId,
      browser: "",
      live: { actions: [{ kind: "open", value: url }], secrets: [], closed: false },
    };
    const off = await events.onUiRecording((live) => {
      if (recording.value) recording.value.live = live;
    });
    try {
      const browser = await ipc.uiRecordStart(url);
      // Relu après l'attente : un arrêt a pu passer entre-temps.
      const now = currentRecording();
      if (now?.stepId === stepId) now.browser = browser;
      stopListening = off;
    } catch (error) {
      off();
      recording.value = null;
      throw error;
    }
  }

  /** Ferme le navigateur et rend les gestes enregistrés. */
  async function stopRecording(): Promise<UiRecording> {
    try {
      return await ipc.uiRecordStop();
    } finally {
      stopListening?.();
      stopListening = null;
      recording.value = null;
    }
  }

  return {
    capture,
    recording,
    startRecording,
    stopRecording,
    catalog,
    byProject,
    seen,
    natures,
    trialNatures,
    news,
    sendingId,
    load,
    loadFor,
    viewOf,
    pin,
    check,
    markSeen,
    nature,
    detect,
    send,
    run,
    cancel,
  };
});
