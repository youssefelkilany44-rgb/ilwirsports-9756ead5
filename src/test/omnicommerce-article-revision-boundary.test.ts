import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readiness: vi.fn(), skills: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/admin-articles.functions", () => ({ buildReadinessReport: mocks.readiness }));
vi.mock("@/lib/product-article.functions", () => ({
  maybeAutoDraftProductArticle: vi.fn(),
  repairExistingProductArticle: vi.fn(),
}));
vi.mock("@/lib/article-source-binding.server", () => ({
  readArticleSourceBinding: vi.fn(async () => ({ fingerprint: "current-source" })),
  matchesArticleSourceBinding: () => true,
}));
vi.mock("@/lib/article-skill-runner.server", () => ({
  recordArticleSkills: mocks.skills,
  reviewNextArticleSkill: vi.fn(async () => ({ state: "idle" })),
}));
vi.mock("@/lib/article-public-evidence.server", () => ({
  verifyNextArticlePublication: vi.fn(async () => ({ state: "idle" })),
}));
vi.mock("@/lib/article-editorial-review.server", () => ({
  publishReviewedEditorialDrafts: vi.fn(async () => ({ published: [], blocked: [] })),
  recoverEditorialReviewQueue: vi.fn(async () => ({ recovered: 0, unavailable: false })),
}));
vi.mock("@/lib/article-hero-autopilot.server", () => ({
  maintainArticleHeroAssets: vi.fn(async () => ({ budget: "not_used" })),
}));
vi.mock("@/lib/article-editorial-autopilot.server", () => ({
  runEditorialPublishingTick: vi.fn(),
}));
vi.mock("@/lib/article-product-priority.server", () => ({ eligibleUnwrittenProductId: vi.fn() }));
vi.mock("@/lib/article-agent-memory.server", () => ({
  rememberArticleDecision: vi.fn(async () => "stored"),
  topicKey: (kind: string, id: string) => `${kind}:${id}`,
}));
vi.mock("@/lib/article-agent-weekly.server", () => ({
  runWeeklyArticleReport: vi.fn(async () => ({ status: "disabled" })),
}));
vi.mock("@/lib/article-autopilot-gsc.server", () => ({
  readSearchSignals: vi.fn(async () => ({ state: "unavailable", reason: "not_configured" })),
  priorityForProduct: () => 0,
  submitArticleSitemap: vi.fn(),
}));

import { runAutopilotTick } from "@/lib/article-autopilot.server";
import {
  DEFAULT_ARTICLE_PIPELINE_POLICY,
  type ArticlePipelineWork,
} from "@/lib/article-pipeline-policy";

const initialVersion = "2026-11-25T01:00:00Z";
const revisedVersion = "2026-11-25T01:01:00Z";
const env = { ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1", ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1" };
const work = (): ArticlePipelineWork => ({
  policy: DEFAULT_ARTICLE_PIPELINE_POLICY,
  stage: "review",
  generationKind: "product",
  turn: 1,
  lease: "00000000-0000-4000-8000-000000000001",
  deadline: Date.now() + 90000,
  runtimeEnabled: true,
});
type Update = { patch: Record<string, unknown>; filters: Record<string, unknown> };
function database(returnedVersion: string | null, manual = false) {
  const article = {
    id: "draft",
    product_id: "product",
    slug: "match-kit-guide",
    status: "draft",
    title: "Match kit buying guide",
    author_name: "ILWIR Editorial",
    updated_at: initialVersion,
    body_md:
      "## Choosing a format\n" +
      "Discuss the format with your organizer before choosing a kit. ".repeat(40) +
      "\n## Ordering with verified details\n[Read the catalog](/product/match-kit)",
    excerpt: "Choose a kit using the published catalog.",
    seo_title: "Match kit guide",
    meta_description: "Check the current catalog and discuss questions before ordering.",
    hero_url: "https://ilwirsports.app/kit.png",
    faq: [1, 2, 3].map((n) => ({
      q: `Question ${n}?`,
      a: "Ask the store about details that the listing does not confirm.",
    })),
    metadata: {
      auto: true,
      article_agent: "product",
      manual_lock: manual,
      source_binding_required: true,
      source_binding: { fingerprint: "current-source" },
    },
  };
  const product = {
    id: "product",
    title: "Match kit",
    slug: "match-kit",
    updated_at: initialVersion,
    description:
      "The listing provides the current kit choices. Ask the store about details that are not recorded. ".repeat(
        3,
      ),
    status: "published",
    is_active: true,
    catalog_visible: true,
    archived_at: null,
    thumb_url: "https://ilwirsports.app/kit.png",
    product_images: [],
  };
  const updates: Update[] = [];
  const from = vi.fn((table: string) => {
    let operation: Update | undefined;
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
      maybeSingle: async () => ({
        data:
          table === "products"
            ? product
            : operation?.patch.status === "published"
              ? { slug: article.slug }
              : { updated_at: returnedVersion },
        error: null,
      }),
    };
    for (const method of [
      "select",
      "eq",
      "contains",
      "order",
      "limit",
      "not",
      "in",
      "is",
      "update",
    ])
      chain[method] = (...args: unknown[]) => {
        if (method === "update") {
          operation = { patch: args[0] as Record<string, unknown>, filters: {} };
          updates.push(operation);
        } else if (method === "eq" && operation) operation.filters[String(args[0])] = args[1];
        return chain;
      };
    return chain;
  });
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === "omni_article_pipeline_pending_products"
        ? [article]
        : name === "omni_growth_claim_events"
          ? { claims: [] }
          : [],
    error: null,
  }));
  return { db: { from, rpc }, updates };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readiness.mockResolvedValue({ score: 100, verdict: "publish" });
  mocks.skills.mockResolvedValue({ state: "passed", id: "review-receipt" });
});

describe("product draft revision after runtime metadata preparation", () => {
  it("reviews and publishes the returned revision while preserving the earlier metadata CAS", async () => {
    const { db, updates } = database(revisedVersion);
    const result = await runAutopilotTick(db as never, env, work());
    expect(result.published).toEqual(["match-kit-guide"]);
    expect(updates).toHaveLength(2);
    expect(updates[0].filters).toMatchObject({
      id: "draft",
      status: "draft",
      updated_at: initialVersion,
    });
    expect(updates[1]).toMatchObject({
      patch: { status: "published" },
      filters: { id: "draft", status: "draft", product_id: "product", updated_at: revisedVersion },
    });
    expect(mocks.skills).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ articleVersion: revisedVersion }),
      expect.any(Object),
    );
  });
  it("stops before readiness, review or publication when the metadata save returns no revision", async () => {
    const { db, updates } = database(null);
    const result = await runAutopilotTick(db as never, env, work());
    expect(result.published).toEqual([]);
    expect(result.blocked).toContain("match-kit-guide:article_version_unavailable");
    expect(updates).toHaveLength(1);
    expect(mocks.readiness).not.toHaveBeenCalled();
    expect(mocks.skills).not.toHaveBeenCalled();
  });
  it("keeps a manually locked draft untouched before any source or metadata mutation", async () => {
    const { db, updates } = database(revisedVersion, true);
    const result = await runAutopilotTick(db as never, env, work());
    expect(result.published).toEqual([]);
    expect(result.blocked).toContain("match-kit-guide:manual_content_protected");
    expect(updates).toEqual([]);
    expect(db.from).not.toHaveBeenCalledWith("products");
    expect(mocks.readiness).not.toHaveBeenCalled();
    expect(mocks.skills).not.toHaveBeenCalled();
  });
});
