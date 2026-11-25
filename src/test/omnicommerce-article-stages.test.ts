import { beforeEach, describe, expect, it, vi } from "vitest";
const lane = vi.hoisted(() => ({ review: vi.fn(), publish: vi.fn(), editorial: vi.fn(), hero: vi.fn(), publicProbe: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/admin-articles.functions", () => ({ buildReadinessReport: vi.fn() }));
vi.mock("@/lib/product-article.functions", () => ({ maybeAutoDraftProductArticle: vi.fn(), repairExistingProductArticle: vi.fn() }));
vi.mock("@/lib/article-source-binding.server", () => ({ readArticleSourceBinding: vi.fn(), matchesArticleSourceBinding: vi.fn() }));
vi.mock("@/lib/article-skill-runner.server", () => ({ recordArticleSkills: vi.fn(), reviewNextArticleSkill: lane.review }));
vi.mock("@/lib/article-public-evidence.server", () => ({ verifyNextArticlePublication: lane.publicProbe }));
vi.mock("@/lib/article-editorial-review.server", () => ({ publishReviewedEditorialDrafts: lane.publish, recoverEditorialReviewQueue: vi.fn(async () => ({ recovered: 0, unavailable: false })) }));
vi.mock("@/lib/article-hero-autopilot.server", () => ({ maintainArticleHeroAssets: lane.hero }));
vi.mock("@/lib/article-editorial-autopilot.server", () => ({ runEditorialPublishingTick: lane.editorial }));
vi.mock("@/lib/article-product-priority.server", () => ({ eligibleUnwrittenProductId: vi.fn(async () => null) }));
vi.mock("@/lib/article-agent-memory.server", () => ({ rememberArticleDecision: vi.fn(async () => "stored"), topicKey: (k: string, id: string) => `${k}:${id}` }));
vi.mock("@/lib/article-agent-weekly.server", () => ({ runWeeklyArticleReport: vi.fn(async () => ({ status: "disabled" })) }));
vi.mock("@/lib/article-autopilot-gsc.server", () => ({ readSearchSignals: vi.fn(async () => ({ state: "unavailable", reason: "not_configured" })), priorityForProduct: () => 0, submitArticleSitemap: vi.fn() }));
import { runAutopilotTick } from "@/lib/article-autopilot.server";
import { DEFAULT_ARTICLE_PIPELINE_POLICY, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";

function db() {
  const response = { data: [], error: null };
  const chain: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => Promise.resolve(response).then(resolve) };
  for (const method of ["select", "eq", "contains", "order", "limit", "not", "in", "is"]) chain[method] = () => chain;
  return { from: vi.fn(() => chain), rpc: vi.fn(async (name: string) => ({ data: name === "omni_growth_claim_events" ? { claims: [] } : [], error: null })) };
}
const env = { LOVABLE_API_KEY: "fixture-only", ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1", ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1" };
const work = (stage: ArticlePipelineWork["stage"]): ArticlePipelineWork => ({ policy: { ...DEFAULT_ARTICLE_PIPELINE_POLICY }, stage, generationKind: "hub", turn: 2, lease: "00000000-0000-4000-8000-000000000001", deadline: Date.now() + 90000 });
beforeEach(() => {
  vi.clearAllMocks();
  lane.review.mockResolvedValue({ state: "review_attempted" });lane.publish.mockResolvedValue({ published: ["reviewed-guide"], blocked: [] });
  lane.hero.mockResolvedValue({ budget: "not_used" });lane.publicProbe.mockResolvedValue({ state: "observed" });
  lane.editorial.mockResolvedValue({ state: "generated_pending_review", attempted: true });
});
describe("bounded staged worker progress", () => {
  it("continues publication and public verification after the independent review stage", async () => {
    const result = await runAutopilotTick(db() as never, env, work("review"));
    expect(lane.review).toHaveBeenCalledOnce();expect(lane.publicProbe).toHaveBeenCalledOnce();expect(lane.publish).toHaveBeenCalledOnce();
    expect(lane.editorial).not.toHaveBeenCalled();expect(result.published).toEqual(["reviewed-guide"]);
    expect(result.budget).toBe("review_stage_completed");
  });
  it("does not let a free hero maintenance error or a public probe starve writing", async () => {
    lane.hero.mockRejectedValue(new Error("fixture free maintenance unavailable"));
    const result = await runAutopilotTick(db() as never, env, work("generation"));
    expect(lane.review).not.toHaveBeenCalled();expect(lane.editorial).toHaveBeenCalledOnce();
    expect(result.editorial?.state).toBe("generated_pending_review");
    expect(result.budget).toBe("product_generation_deferred_for_editorial");
  });
  it("keeps hero ticks from starting a second writing or review call", async () => {
    const result = await runAutopilotTick(db() as never, env, work("hero"));
    expect(lane.hero).toHaveBeenCalledOnce();expect(lane.editorial).not.toHaveBeenCalled();expect(lane.review).not.toHaveBeenCalled();
    expect(result.budget).toBe("hero_stage_completed");
  });
  it("does not start a provider stage when the tick time is already spent", async () => {
    const expired = { ...work("generation"), deadline: Date.now() - 1 };
    const result = await runAutopilotTick(db() as never, env, expired);
    expect(lane.editorial).not.toHaveBeenCalled();expect(lane.hero).not.toHaveBeenCalled();expect(lane.publicProbe).not.toHaveBeenCalled();
    expect(result.budget).toBe("generation_deferred_for_tick_time_budget");
  });
});
