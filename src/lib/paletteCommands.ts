/**
 * Commandes de la palette Ctrl+K (écran 1.5-a ; étude des parcours, X10 révisé au § 12, O13) :
 * elles ne paraissent qu'après « > », pour ne pas se mêler aux éléments du même nom. Liste
 * déclarative, pure et testée : ce que l'onglet actif permet (exécuter son test ou son dossier),
 * les environnements du projet courant (« Environnement : Recette »), les créations, puis le
 * catalogue des étapes avec ses nouveautés (docs/plan-meme-barre.md, MB11). La palette les exécute
 * par les actions existantes des stores ; le filtre est un filtre d'affichage, sans casse ni accents,
 * comme celui du référentiel (`lib/treeFilter.ts`).
 */
import { countLabel } from "@/lib/format";
import { fold, highlight, type NamePart } from "@/lib/treeFilter";

/** Ce que fait une commande ; la palette l'exécute par l'action du store qui convient. */
export type CommandAction =
  /**
   * Run du test ou du dossier ; `stay` : il s'affiche dans l'onglet du test, déjà actif (T10),
   * sinon l'onglet du run s'ouvre.
   */
  | { kind: "run"; projectId: string; path: string; stay: boolean }
  /** Environnement actif du projet. */
  | { kind: "environment"; projectId: string; name: string }
  /** Page des environnements du projet. */
  | { kind: "environments"; projectId: string }
  | { kind: "newProject"; workspaceId: string | null }
  /** Import unique : dans le projet courant s'il y en a un, sinon un nouveau projet. */
  | { kind: "import"; projectId: string | null; workspaceId: string | null }
  /** Catalogue des étapes, vu depuis le projet courant s'il y en a un. */
  | { kind: "steps"; projectId: string | null };

export interface PaletteCommand {
  /** Identifiant stable (clé de liste). */
  id: string;
  label: string;
  /** Où elle agit (« boutique-tests · sur Local »). */
  detail: string;
  action: CommandAction;
}

/** Commande retenue par la saisie, avec les passages du libellé à surligner. */
export interface ShownCommand {
  command: PaletteCommand;
  parts: NamePart[];
}

/** Ce que la palette sait de l'endroit où l'on est. */
export interface CommandContext {
  /**
   * Test ou dossier de l'onglet actif (ou test de l'étape ouverte), à exécuter ; `tab` : c'est
   * l'onglet du test lui-même.
   */
  target: { projectId: string; path: string; name: string; test: boolean; tab: boolean } | null;
  /** Projet courant : celui de l'onglet actif, sinon le projet ouvert. */
  project: {
    id: string;
    name: string;
    /** Environnement actif, `null` s'il n'y en a aucun. */
    active: string | null;
    environments: { name: string; protected: boolean }[];
  } | null;
  /** Workspace courant, où ranger un nouveau projet. */
  workspaceId: string | null;
  /** Natures d'étape arrivées dans le catalogue depuis sa dernière visite. */
  news: number;
}

/** Préfixe qui passe la palette en mode commandes. */
export const COMMAND_PREFIX = ">";

/** La saisie demande les commandes (« > exécuter »). */
export function isCommandText(text: string): boolean {
  return text.trimStart().startsWith(COMMAND_PREFIX);
}

/** Saisie sans le « > » : ce qui filtre les commandes. */
export function commandQuery(text: string): string {
  return text.trimStart().slice(COMMAND_PREFIX.length).trim();
}

/** Commandes possibles ici, dans l'ordre de la palette. */
export function paletteCommands(context: CommandContext): PaletteCommand[] {
  const commands: PaletteCommand[] = [];
  const { target, project } = context;
  if (target) {
    const what = target.test ? "le test" : "le dossier";
    const where =
      project && project.id === target.projectId && project.active !== null
        ? `${project.name} · sur ${project.active}`
        : (project?.name ?? "");
    commands.push({
      id: `run:${target.projectId}:${target.path}`,
      label: `Exécuter ${what} « ${target.name} »`,
      detail: where,
      action: {
        kind: "run",
        projectId: target.projectId,
        path: target.path,
        stay: target.test && target.tab,
      },
    });
  }
  if (project) {
    for (const env of project.environments) {
      const detail = [
        project.name,
        env.name === project.active ? "actif" : null,
        env.protected ? "protégé" : null,
      ]
        .filter((part) => part !== null)
        .join(" · ");
      commands.push({
        id: `env:${project.id}:${env.name}`,
        label: `Environnement : ${env.name}`,
        detail,
        action: { kind: "environment", projectId: project.id, name: env.name },
      });
    }
    commands.push({
      id: `envs:${project.id}`,
      label: "Gérer les environnements…",
      detail: project.name,
      action: { kind: "environments", projectId: project.id },
    });
  }
  commands.push(
    {
      id: "new-project",
      label: "Nouveau projet…",
      detail: "",
      action: { kind: "newProject", workspaceId: context.workspaceId },
    },
    {
      id: "import",
      label: "Importer…",
      detail: project
        ? `dans ${project.name} ou un nouveau projet`
        : "Bruno, OpenCollection, OpenAPI",
      action: { kind: "import", projectId: project?.id ?? null, workspaceId: context.workspaceId },
    },
    {
      id: "steps",
      label: "Catalogue des étapes",
      detail: context.news === 0 ? "" : countLabel(context.news, "nouveauté", "nouveautés"),
      action: { kind: "steps", projectId: project?.id ?? null },
    },
  );
  return commands;
}

/**
 * Commandes dont le libellé contient chaque mot saisi, sans casse ni accents ; l'ordre de la
 * liste est gardé. Sans mot, toutes.
 */
export function filterCommands(commands: PaletteCommand[], query: string): ShownCommand[] {
  const words = query
    .split(/\s+/)
    .filter((word) => word !== "")
    .map(fold);
  const filter = words.length === 0 ? null : { words, tags: [], methods: [] };
  return commands
    .filter((command) => {
      const label = fold(command.label);
      return words.every((word) => label.includes(word));
    })
    .map((command) => ({ command, parts: highlight(command.label, filter) }));
}
