import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import {
  DEFAULT_ARTICLE_PIPELINE_POLICY,
  articleStageFits,
  parseArticlePipelinePolicy,
  parseArticlePublicationDay,
  type ArticlePipelineWork,
} from "@/lib/article-pipeline-policy";
import {
  malaysiaDate,
  articleProviderUsage,
  claimDailyArticleSlot,
  startArticleProviderAttempt,
} from "@/lib/article-agent-budget.server";
import { articleStyleFlags, humanizeArticleDraft } from "@/lib/article-style-policy";

describe("Article Brain daily policy", () => {
  it("uses ten first publications with separate bounded writing/revision/review/hero allowances", () => {
    expect(parseArticlePipelinePolicy(DEFAULT_ARTICLE_PIPELINE_POLICY)).toEqual(
      DEFAULT_ARTICLE_PIPELINE_POLICY,
    );
    expect(DEFAULT_ARTICLE_PIPELINE_POLICY.publicationTarget).toBe(10);
    for (const bad of [
      null,
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, version: "unknown" },
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, publicationTarget: 5 },
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, generationAttempts: 11 },
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, reviewAttempts: 11 },
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, generationAttempts: 2, revisionAttempts: 3 },
      { ...DEFAULT_ARTICLE_PIPELINE_POLICY, maxTickDurationMs: 120000 },
    ]) {
      expect(parseArticlePipelinePolicy(bad)).toBeNull();
    }
  });
  it("crosses midnight exactly at UTC16:00, independently of machine timezone", () => {
    expect(malaysiaDate(new Date("2026-11-24T15:59:59.999Z"))).toBe("2026-11-24");
    expect(malaysiaDate(new Date("2026-11-24T16:00:00Z"))).toBe("2026-11-25");
    expect(malaysiaDate(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01");
  });
  it("defers a provider when its bounded duration cannot fit the tick", () => {
    const work = { deadline: 80000 } as ArticlePipelineWork;
    expect(articleStageFits(work, 73000, 7000)).toBe(true);
    expect(articleStageFits(work, 73000, 7001)).toBe(false);
    expect(articleStageFits({ ...work, deadline: Number.NaN }, 1)).toBe(false);
  });
  it("never treats an incomplete or internally contradictory day as accepted", () => {
    const day = {
      day: "2026-11-25",
      timeZone: "Asia/Kuala_Lumpur",
      policyVersion: DEFAULT_ARTICLE_PIPELINE_POLICY.version,
      target: 10,
      attempted: 10,
      generated: 10,
      rejected: 0,
      published: 10,
      publiclyVerified: 10,
      verifiedBacklog: 0,
      reviewableBacklog: 0,
      generationRemaining: 0,
      reviewRemaining: 0,
      shortfall: 0,
      publicVerificationShortfall: 0,
      minimumGenerationDeficit: 0,
      minimumReviewDeficit: 0,
      completeDay: false,
      fullDayObserved: false,
      accepted: false,
      spendingEvidence: "attempt_caps_only_cost_unavailable",
      alert: "none",
    };
    expect(parseArticlePublicationDay(day)?.accepted).toBe(false);
    expect(parseArticlePublicationDay({ ...day, accepted: true })).toBeNull();
    expect(parseArticlePublicationDay({ ...day, publiclyVerified: 11 })).toBeNull();
    expect(parseArticlePublicationDay({ ...day, published: 9 })).toBeNull();
    expect(parseArticlePublicationDay({ ...day, completeDay: true, accepted: true })).toBeNull();
    expect(
      parseArticlePublicationDay({
        ...day,
        completeDay: true,
        fullDayObserved: true,
        accepted: true,
      })?.accepted,
    ).toBe(true);
    expect(parseArticlePublicationDay({ ...day, generationRemaining: undefined })).toBeNull();
  });
  it("records measured provider tokens only when coherent and never fabricates missing costs", () => {
    expect(
      articleProviderUsage({ prompt_tokens: 20, completion_tokens: 30, total_tokens: 50 }),
    ).toEqual({ inputTokens: 20, outputTokens: 30, totalTokens: 50 });
    for (const value of [
      undefined,
      {},
      { prompt_tokens: -1, completion_tokens: 30, total_tokens: 29 },
      { prompt_tokens: 20, completion_tokens: 30, total_tokens: 60 },
    ])
      expect(articleProviderUsage(value)).toBeNull();
  });
  it("uses the leased global reservation and fails closed before provider start", async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }), from: vi.fn() };
    const work = { lease: "00000000-0000-4000-8000-000000000001" } as ArticlePipelineWork;
    expect(
      await claimDailyArticleSlot(db as never, "hub", "2026-11-25", 10, {
        work,
        stage: "generation",
      }),
    ).toBeNull();
    expect(db.rpc).toHaveBeenCalledWith(
      "omni_article_pipeline_budget",
      expect.objectContaining({ p_lease: work.lease, p_kind: "hub", p_stage: "generation" }),
    );
    expect(db.from).not.toHaveBeenCalled();
    await expect(startArticleProviderAttempt(db as never, work, "id")).rejects.toThrow(
      "reservation no longer current",
    );
  });
  it("rejects malformed spending receipts and preserves database errors before a paid attempt", async () => {
    const work = { lease: "00000000-0000-4000-8000-000000000001" } as ArticlePipelineWork;
    const id = "00000000-0000-4000-8000-000000000002";
    const db = { rpc: vi.fn(), from: vi.fn() };
    for (const data of [
      {},
      { id, slot: 0 },
      { id, slot: 1.5 },
      { id, slot: 11 },
      { id: "wrong", slot: 1 },
    ]) {
      db.rpc.mockResolvedValue({ data, error: null });
      await expect(
        claimDailyArticleSlot(db as never, "hub", "2026-11-25", 10, {
          work,
          stage: "generation",
        }),
      ).rejects.toThrow("spending receipt invalid");
    }
    db.rpc.mockResolvedValue({ data: { id, slot: 1 }, error: { message: "ledger unavailable" } });
    await expect(
      claimDailyArticleSlot(db as never, "hub", "2026-11-25", 10, {
        work,
        stage: "generation",
      }),
    ).rejects.toThrow("spending ledger unavailable");
    db.rpc.mockResolvedValue({ data: { id, slot: 1 }, error: null });
    expect(
      await claimDailyArticleSlot(db as never, "hub", "2026-11-25", 10, {
        work,
        stage: "generation",
      }),
    ).toEqual({ id, slot: 1 });
    expect(db.from).not.toHaveBeenCalled();
  });
});

describe("bounded plain language pass", () => {
  it("preserves facts, URLs, quoted phrases and code while recording a digest of the actual result", () => {
    const before =
      'It is important to note that 12 players arrive at 19:30 in order to warm up.\n[It is worth noting that](https://example.com/12)\n"delve into"\n```\ndelve into\n```';
    const edit = humanizeArticleDraft(before);
    expect(edit.body).toContain("12 players arrive at 19:30 to warm up.");
    expect(edit.body).toContain(
      '[It is worth noting that](https://example.com/12)\n"delve into"\n```\ndelve into\n```',
    );
    expect(edit.receipt.sourceDigest).not.toBe(edit.receipt.resultDigest);
    expect(edit.receipt.edits).toBe(2);
    expect(edit.receipt.flags).not.toContain("canned_exploration");
    expect(edit.receipt.flags).toContain("empty_importance"); // visible link label still needs review
  });
  it("keeps unresolved style findings as publication blockers", () => {
    expect(articleStyleFlags("Unlock your potential with unparalleled advice.")).toEqual([
      "marketing_superlative",
    ]);
    expect(articleStyleFlags("Agree on substitutions before the game.")).toEqual([]);
    expect(humanizeArticleDraft("We delve into the checklist.").receipt.flags).toEqual([]);
  });
});
