/**
 * Faux cœur du tableau de bord de la recette (V8 lot B, docs/plan-v8.md), en mémoire. Le calcul
 * est testé côté Rust (`core/src/recette/dashboard_tests.rs`) : ce faux cœur rend des vues posées
 * par le test ou le scénario (par défaut, celles de la maquette 6.7 : Boutique v3), et applique
 * « Changer la catégorie » et l'export.
 */
import type {
  CommandError,
  DashboardTarget,
  DashboardView,
  ExitView,
  FailureCategory,
  ProductDashboard,
  VersionDashboard,
} from "@/types/ipc";

export interface FakeDashboard {
  /** Tableau de bord des produits, par projet. */
  products: Record<string, DashboardView>;
  /** Un produit, par `projet::produit`. */
  product: Record<string, ProductDashboard>;
  /** Une version, par `projet::version` (l'environnement retenu est dans la vue). */
  versions: Record<string, VersionDashboard>;
  /** Catégories changées : `projet::version::chemin`. */
  changed: Record<string, FailureCategory>;
  /** Derniers exports (`null` : sélecteur fermé). */
  exported: { target: DashboardTarget; format: string }[];
  picked: string | null;
}

export function createFakeDashboard(): FakeDashboard {
  return {
    products: {},
    product: {},
    versions: {},
    changed: {},
    exported: [],
    picked: "tableau.html",
  };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const COMMANDS = new Set([
  "recette_dashboard",
  "recette_dashboard_product",
  "recette_dashboard_version",
  "recette_failure_category",
  "recette_dashboard_export",
]);

export function handleDashboard(
  d: FakeDashboard,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  if (!COMMANDS.has(cmd)) return undefined;
  const project = args.project as string;
  switch (cmd) {
    case "recette_dashboard":
      return structuredClone(d.products[project] ?? { products: [], activity: [], problems: [] });
    case "recette_dashboard_product": {
      const view = d.product[`${project}::${String(args.product)}`];
      return structuredClone(view ?? fail("notFound", "Ce produit n'existe plus."));
    }
    case "recette_dashboard_version": {
      const view = d.versions[`${project}::${String(args.version)}`];
      if (!view) return fail("notFound", "Cette version n'existe plus.");
      const env = args.environment as string | null;
      const copy = structuredClone(view);
      if (env !== null && env !== view.environment) {
        // Un autre environnement : rien d'exécuté dans ce faux cœur.
        return {
          ...copy,
          environment: env,
          execution: null,
          trend: [],
          categories: [],
          flaky: [],
          failures: [],
          anomalies: [],
        } satisfies VersionDashboard;
      }
      return copy;
    }
    case "recette_failure_category": {
      const view = d.versions[`${project}::${String(args.version)}`];
      const row = view?.failures.find((f) => f.path === args.path);
      if (!view || !row) return fail("notFound", "Cet échec n'existe plus.");
      row.category = args.category as FailureCategory;
      row.recategorized = true;
      d.changed[`${project}::${view.version}::${row.path}`] = row.category;
      view.categories = (["product", "test", "environment"] as FailureCategory[]).map(
        (category) => ({
          category,
          count: view.failures.filter((f) => f.category === category).length,
        }),
      );
      return null;
    }
    case "recette_dashboard_export":
      d.exported.push({
        target: structuredClone(args.target as DashboardTarget),
        format: String(args.format),
      });
      return d.picked;
  }
  return undefined;
}

/** Les vues de la maquette (6.7-a, 6.7-b, 6.5-b bis, 6.7-d) pour le projet `project`. */
export function boutiqueDashboard(d: FakeDashboard, project: string, exit: ExitView | null): void {
  d.products[project] = {
    products: [
      {
        id: "boutique",
        name: "Boutique",
        requirements: 42,
        current: "boutique-v3",
        currentNumber: "v3",
        passRate: 96,
        coverage: 83,
        criticalUncovered: 3,
        versions: [
          { id: "boutique-v3", number: "v3", state: "inProgress", passRate: 96 },
          { id: "boutique-v2", number: "v2", state: "validated", passRate: 100 },
          { id: "boutique-v1", number: "v1", state: "validated", passRate: 100 },
        ],
      },
      {
        id: "back-office",
        name: "Back-office",
        requirements: 18,
        current: "back-office-v1",
        currentNumber: "v1",
        passRate: 64,
        coverage: 72,
        criticalUncovered: 1,
        versions: [
          { id: "back-office-v2", number: "v2", state: "planned", passRate: null },
          { id: "back-office-v1", number: "v1", state: "inProgress", passRate: 64 },
        ],
      },
      {
        id: "api-partenaires",
        name: "API partenaires",
        requirements: 11,
        current: "api-partenaires-v4",
        currentNumber: "v4",
        passRate: 100,
        coverage: 100,
        criticalUncovered: 0,
        versions: [
          { id: "api-partenaires-v4", number: "v4", state: "validated", passRate: 100 },
          { id: "api-partenaires-v3", number: "v3", state: "validated", passRate: 100 },
          { id: "api-partenaires-v2", number: "v2", state: "validated", passRate: 98 },
        ],
      },
    ],
    activity: [
      {
        productId: "boutique",
        product: "Boutique",
        version: "boutique-v3",
        versionNumber: "v3",
        text: "Complète · Recette fonctionnelle · E3 · 2 échecs",
        at: "2026-11-06T10:05",
        failed: true,
      },
      {
        productId: "back-office",
        product: "Back-office",
        version: "back-office-v1",
        versionNumber: "v1",
        text: "Recette fabricant · E2 · 2 échecs",
        at: "2026-11-05T16:20",
        failed: true,
      },
      {
        productId: "boutique",
        product: "Boutique",
        version: "boutique-v3",
        versionNumber: "v3",
        text: "Non-régression · Recette fabricant · E2 · tout réussi",
        at: "2026-11-03T09:00",
        failed: false,
      },
      {
        productId: "api-partenaires",
        product: "API partenaires",
        version: "api-partenaires-v4",
        versionNumber: "v4",
        text: "Version validée",
        at: "2026-10-28T00:00",
        failed: false,
      },
    ],
    problems: [],
  };
  const envs = ["Local", "Recette fabricant", "Recette fonctionnelle", "Pré-production"];
  d.product[`${project}::boutique`] = {
    id: "boutique",
    name: "Boutique",
    requirements: 42,
    environments: envs,
    versions: [
      {
        id: "boutique-v3",
        number: "v3",
        label: "Paiement en plusieurs fois",
        state: "inProgress",
        due: "2026-11-15",
        validated: "",
        environments: [
          { environment: "Local", outcome: "passed" },
          { environment: "Recette fabricant", outcome: "passed" },
          { environment: "Recette fonctionnelle", outcome: "failed" },
          { environment: "Pré-production", outcome: "notRun" },
        ],
        passRate: 96,
        coverage: 83,
        requirements: 42,
        criticalUncovered: 3,
        defects: 5,
      },
      {
        id: "boutique-v2",
        number: "v2",
        label: "",
        state: "validated",
        due: "",
        validated: "2026-10-12",
        environments: envs.map((environment) => ({ environment, outcome: "passed" as const })),
        passRate: 100,
        coverage: 95,
        requirements: 41,
        criticalUncovered: 0,
        defects: 7,
      },
      {
        id: "boutique-v1",
        number: "v1",
        label: "",
        state: "validated",
        due: "",
        validated: "2026-09-15",
        environments: envs.map((environment) => ({ environment, outcome: "passed" as const })),
        passRate: 100,
        coverage: 100,
        requirements: 30,
        criticalUncovered: 0,
        defects: 4,
      },
    ],
  };
  d.versions[`${project}::boutique-v3`] = {
    product: "boutique",
    productName: "Boutique",
    version: "boutique-v3",
    versionNumber: "v3",
    state: "inProgress",
    environment: "Recette fonctionnelle",
    environments: envs,
    execution: {
      campaign: "Complète",
      campaignId: "complete",
      number: 3,
      started: "2026-11-06T10:05",
      finished: "2026-11-06T10:05",
      passed: 16,
      failed: 2,
      broken: 0,
      skipped: 0,
      total: 18,
      by: "Testeur",
    },
    trend: [
      { number: 1, started: "2026-11-04T09:12", passed: 11, failed: 7, broken: 0, total: 18 },
      { number: 2, started: "2026-11-05T14:40", passed: 14, failed: 4, broken: 0, total: 18 },
      { number: 3, started: "2026-11-06T10:05", passed: 16, failed: 2, broken: 0, total: 18 },
    ],
    categories: [
      { category: "product", count: 2 },
      { category: "test", count: 0 },
      { category: "environment", count: 0 },
    ],
    requirements: {
      inForce: 42,
      covered: 31,
      criticalUncovered: 3,
      byType: [
        { type: "business", total: 26, covered: 22, failed: 1 },
        { type: "security", total: 8, covered: 4, failed: 0 },
        { type: "operations", total: 6, covered: 3, failed: 0 },
        { type: "regulatory", total: 2, covered: 2, failed: 0 },
      ],
    },
    flaky: [
      {
        path: "Rembourser",
        name: "Rembourser",
        outcomes: ["passed", "passed", "failed"],
        recurrent: false,
        text: "réussi, réussi, échoué — régression à E3",
      },
      {
        path: "Paiement/Payer sur la page de paiement",
        name: "Payer sur la page de paiement",
        outcomes: ["failed", "failed", "passed"],
        recurrent: false,
        text: "corrigé à E3",
      },
      {
        path: "commandes/Créer une commande",
        name: "Créer une commande",
        outcomes: ["failed", "failed", "failed"],
        recurrent: true,
        text: "toujours en échec depuis E1 · ANO-0042",
      },
    ],
    exit,
    context: {
      contracts: [
        { name: "commandes", version: "v2.4.0" },
        { name: "paiements", version: "v1.3.0" },
      ],
      tool: "Arnod 0.9 · Windows",
      by: "Testeur",
    },
    anomalies: [
      {
        id: "ANO-0042",
        severity: "major",
        status: "created",
        title: "En-tête Location absent à la création",
      },
      {
        id: "ANO-0040",
        severity: "major",
        status: "inProgress",
        title: "Montant renvoyé en texte",
      },
      {
        id: "ANO-0038",
        severity: "minor",
        status: "toVerify",
        title: "Bouton « Payer » trop lent",
      },
    ],
    failures: [
      {
        path: "commandes/Créer une commande",
        name: "Créer une commande",
        number: 3,
        category: "product",
        recategorized: false,
        cause: "headers.Location — en-tête absent de la réponse",
        stepNumber: 1,
        step: "Créer une commande",
        request: null,
        anomaly: "ANO-0042",
        anomalyStatus: "created",
        covers: ["EX-CMD-004"],
        endpoint: "POST /orders",
        history: [
          {
            number: 3,
            started: "2026-11-06T10:05",
            outcome: "failed",
            cause: "headers.Location — en-tête absent de la réponse",
            durationMs: 64,
          },
          {
            number: 2,
            started: "2026-11-05T14:40",
            outcome: "failed",
            cause: "headers.Location — en-tête absent de la réponse",
            durationMs: 71,
          },
          {
            number: 1,
            started: "2026-11-04T09:12",
            outcome: "failed",
            cause: "headers.Location — en-tête absent de la réponse",
            durationMs: 68,
          },
        ],
        evolution: { kind: "alwaysFailed" },
        flaky: false,
      },
      {
        path: "Rembourser",
        name: "Rembourser",
        number: 3,
        category: "product",
        recategorized: false,
        cause: 'body.amount — attendu number, reçu "59.80"',
        stepNumber: 2,
        step: "Rembourser la commande",
        request: null,
        anomaly: "ANO-0040",
        anomalyStatus: "inProgress",
        covers: ["EX-PAI-012"],
        endpoint: "POST /refunds",
        history: [
          {
            number: 3,
            started: "2026-11-06T10:05",
            outcome: "failed",
            cause: 'body.amount — attendu number, reçu "59.80"',
            durationMs: 92,
          },
          {
            number: 2,
            started: "2026-11-05T14:40",
            outcome: "passed",
            cause: null,
            durationMs: 88,
          },
          {
            number: 1,
            started: "2026-11-04T09:12",
            outcome: "passed",
            cause: null,
            durationMs: 90,
          },
        ],
        evolution: { kind: "regressed", since: 3 },
        flaky: true,
      },
    ],
    problems: [],
  };
}
