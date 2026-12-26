/**
 * « Nouvelle campagne » dans le faux cœur (docs/plan-recette-courte.md, RE1 à RE3) : ce que la
 * fenêtre propose et ce qu'elle crée d'un coup. Mêmes règles et mêmes textes que
 * `recette::new_campaign`, testés côté Rust (`core/src/recette/new_campaign_tests.rs`).
 */
import type {
  CampaignDraft,
  CampaignField,
  CampaignProposal,
  CommandError,
  NewCampaignSource,
  Product,
  ProductVersion,
} from "@/types/ipc";

import {
  campaignTests,
  fail,
  freeId,
  include,
  knownTests,
  playedOn,
  productsOf,
  refusedText,
  same,
  slug,
  unplayed,
  type CampaignStore,
  type FakeCampaign,
  type Known,
} from "./fakeCampaignTests";
import { ensureVersion, type FakeRecette } from "./fakeRecette";
import type { FakeWorkbench } from "./fakeWorkbench";

export interface NewCampaignCtx {
  store: CampaignStore;
  recette: FakeRecette;
  wb: FakeWorkbench;
  project: string;
}

const MAX_PLACE = 60;
const MAX_NAME = 80;

const flat = (text: string): string => text.split(/\s+/).filter(Boolean).join(" ");

/** Produit et version proposés : en cours, sinon déjà en validation, sinon la dernière (RE2). */
function proposed(ctx: NewCampaignCtx, products: Product[]) {
  const rank = (v: ProductVersion): number => {
    if (v.validated !== "") return 2;
    if (v.state === "inProgress") return 0;
    return ctx.store.validations.has(v.id) ? 1 : 2;
  };
  const all = products.flatMap((p) => [...p.versions].reverse().map((v) => ({ p, v })));
  return all.reduce<(typeof all)[number] | null>(
    (best, x) => (best === null || rank(x.v) < rank(best.v) ? x : best),
    null,
  );
}

function place(ctx: NewCampaignCtx, draft: CampaignDraft): [string, string] {
  const products = productsOf(ctx.recette, ctx.project);
  const written = draft.product;
  const chosen = written === null ? products : products.filter((p) => same(p.name, written));
  const current = proposed(ctx, chosen);
  return [
    written ?? current?.p.name ?? products[0]?.name ?? "",
    draft.version ?? current?.v.number ?? "v1",
  ];
}

function empty(name: string): FakeCampaign {
  return {
    name,
    folders: [],
    tests: [],
    tags: [],
    plan: null,
    excluded: {},
    conclusions: {},
    closed: false,
  };
}

/** Campagne sans nom que donne une source (`camp_files::selection`). */
function selection(
  ctx: NewCampaignCtx,
  known: Known[],
  siblings: Map<string, FakeCampaign>,
  source: NewCampaignSource,
): FakeCampaign {
  const campaign = empty("");
  switch (source.kind) {
    case "all":
      campaign.folders = [""];
      return campaign;
    case "plan":
      if (source.id === "") fail("invalidRequest", "Choisissez un plan de test.");
      if (!ctx.store.plans.has(source.id)) fail("notFound", "Ce plan de test n'existe plus.");
      campaign.plan = source.id;
      return campaign;
    case "tags":
      campaign.tags = source.tags.map((t) => t.trim().replace(/^#+/, "")).filter((t) => t !== "");
      if (campaign.tags.length === 0) fail("invalidRequest", "Choisissez au moins une étiquette.");
      return campaign;
    case "campaign": {
      if (source.id === "") fail("invalidRequest", "Choisissez une campagne.");
      const other = siblings.get(source.id) ?? fail("notFound", "Cette campagne n'existe plus.");
      return { ...structuredClone(other), name: "", conclusions: {}, closed: false };
    }
    default: {
      if (source.paths.length === 0) fail("invalidRequest", "Choisissez au moins un test.");
      const chosen = unplayed(known, { tests: [], folders: [] }, source.paths);
      if (typeof chosen === "string")
        return fail("invalidRequest", refusedText(chosen, "La campagne", source.paths));
      include(known, campaign, chosen);
      return campaign;
    }
  }
}

/** Nom tiré de la source (RE3). */
function nameFrom(
  ctx: NewCampaignCtx,
  siblings: Map<string, FakeCampaign>,
  source: NewCampaignSource,
): string {
  switch (source.kind) {
    case "all":
      return "Complète";
    case "plan":
      return ctx.store.plans.get(source.id)?.name ?? "Campagne";
    case "campaign":
      return siblings.get(source.id)?.name ?? "Campagne";
    case "tests":
      return (
        (source.paths.length === 1 && source.paths[0]?.split("/").at(-1)?.slice(0, MAX_NAME)) ||
        "Sélection"
      );
    case "tags": {
      let name = "";
      for (const tag of source.tags) {
        const longer = `${name} #${tag.trim().replace(/^#+/, "")}`.trim();
        if (longer.length > MAX_NAME) break;
        name = longer;
      }
      return name === "" ? "Par étiquettes" : name;
    }
  }
}

/** Le même nom s'il est libre, sinon numéroté : « Complète 2 », « Sprint 13 » après « Sprint 12 ». */
function freeName(base: string, siblings: Map<string, FakeCampaign>): string {
  const taken = (name: string) => [...siblings.values()].some((c) => same(c.name, name));
  if (!taken(base)) return base;
  const numbered = /^(.*) (\d+)$/.exec(base);
  const stem = numbered?.[1] ?? base;
  let number = Number(numbered?.[2] ?? 1);
  let name: string;
  do {
    number += 1;
    const suffix = ` ${String(number)}`;
    name = `${stem.slice(0, MAX_NAME - suffix.length).trimEnd()}${suffix}`;
  } while (taken(name));
  return name;
}

interface Problem {
  field: CampaignField;
  error: CommandError;
}

function prepare(ctx: NewCampaignCtx, draft: CampaignDraft): [CampaignProposal, Problem[]] {
  const problems: Problem[] = [];
  const attempt = <T>(field: CampaignField, run: () => T, otherwise: T): T => {
    try {
      return run();
    } catch (error) {
      problems.push({ field, error: error as CommandError });
      return otherwise;
    }
  };
  const clean = (text: string, missing: string, tooLong: string): string => {
    const value = flat(text);
    if (value === "") fail("invalidRequest", missing);
    if (value.length > MAX_PLACE) fail("invalidRequest", tooLong);
    return value;
  };
  const [askedProduct, askedVersion] = place(ctx, draft);
  const product = attempt(
    "product",
    () =>
      clean(
        askedProduct,
        "Donnez un nom de produit.",
        `Le nom de produit ne dépasse pas ${String(MAX_PLACE)} caractères.`,
      ),
    askedProduct,
  );
  const version = attempt(
    "version",
    () =>
      clean(
        askedVersion,
        "Donnez un numéro ou libellé de version.",
        `Le numéro ou libellé de version ne dépasse pas ${String(MAX_PLACE)} caractères.`,
      ),
    askedVersion,
  );
  const products = productsOf(ctx.recette, ctx.project);
  const knownProduct = products.find((p) => same(p.name, product));
  const knownVersion = knownProduct?.versions.find((v) => same(v.number, version));

  // Le référentiel tel que la campagne le verra : une version nouvelle se place après les autres.
  const after: FakeRecette = {
    ...ctx.recette,
    products: { ...ctx.recette.products, [ctx.project]: structuredClone(products) },
  };
  const known =
    problems.length === 0
      ? knownTests(
          ctx.wb,
          after,
          ctx.project,
          ensureVersion(after, ctx.project, product, version).version,
        )
      : knownTests(ctx.wb, ctx.recette, ctx.project);
  const siblings: Map<string, FakeCampaign> =
    (knownVersion && ctx.store.validations.get(knownVersion.id)?.campaigns) ?? new Map();
  const testsOf = (campaign: FakeCampaign) =>
    campaignTests(
      campaign,
      campaign.plan === null ? undefined : ctx.store.plans.get(campaign.plan),
      known,
    ).tests;
  const tests = attempt(
    "tests",
    () => {
      const chosen = selection(ctx, known, siblings, draft.source);
      const all = testsOf(chosen);
      if (draft.launch !== null && playedOn(chosen, all, draft.launch).length === 0) {
        problems.push({
          field: "tests",
          error: {
            kind: "invalidRequest",
            message: `Aucun test de cette campagne n'est joué sur « ${draft.launch} ».`,
          },
        });
      }
      return all.length;
    },
    0,
  );
  const written = draft.name;
  const name =
    written === null
      ? freeName(nameFrom(ctx, siblings, draft.source), siblings)
      : attempt(
          "name",
          () => {
            const value = flat(written);
            if (value === "") fail("invalidRequest", "Donnez un nom à la campagne.");
            if ([...siblings.values()].some((c) => same(c.name, value)))
              fail("nameTaken", `La campagne « ${value} » existe déjà dans cette validation.`);
            return value;
          },
          written,
        );
  return [
    {
      product: knownProduct?.name ?? product,
      version: knownVersion?.number ?? version,
      newProduct: !knownProduct && product !== "",
      newVersion: !knownVersion && version !== "",
      name,
      tests,
      all: known.filter((t) => t.applies).length,
      campaigns: [...siblings.entries()].map(([id, c]) => ({
        id,
        name: c.name,
        tests: testsOf(c).length,
      })),
      problems: problems.map(({ field, error }) => ({ field, message: error.message })),
    },
    problems,
  ];
}

/** Ce que donnera la campagne décrite par la fenêtre ; rien n'est écrit. */
export function proposeCampaign(ctx: NewCampaignCtx, draft: CampaignDraft): CampaignProposal {
  return prepare(ctx, draft)[0];
}

/** Crée la campagne, avec le produit, la version et la validation qui lui manquent ; ou rien (R1). */
export function createCampaign(
  ctx: NewCampaignCtx,
  draft: CampaignDraft,
): { version: string; id: string } {
  const [proposal, problems] = prepare(ctx, draft);
  const first = problems[0];
  if (first) throw first.error;
  const { product, version } = ensureVersion(
    ctx.recette,
    ctx.project,
    proposal.product,
    proposal.version,
  );
  let validation = ctx.store.validations.get(version);
  if (!validation) {
    validation = { product, campaigns: new Map(), executions: new Map() };
    ctx.store.validations.set(version, validation);
  }
  const { campaigns } = validation;
  const known = knownTests(ctx.wb, ctx.recette, ctx.project, version);
  const campaign = { ...selection(ctx, known, campaigns, draft.source), name: proposal.name };
  const id = freeId(
    slug(proposal.name),
    (x) => x === "validation" || x === "executions" || campaigns.has(x),
    "campagne",
  );
  campaigns.set(id, campaign);
  return { version, id };
}
