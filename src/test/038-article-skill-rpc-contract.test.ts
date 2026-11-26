// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/article-source-binding.server", () => ({
  readArticleSourceBinding: vi.fn(),
  matchesArticleSourceBinding: vi.fn(),
}));
import { recordArticleSkills, reviewNextArticleSkill } from "@/lib/article-skill-runner.server";
import { evaluateArticleSkills, type ArticleSkillInput } from "@/lib/article-skill-registry";
const id = "11111111-1111-4111-8111-111111111111",
  articleId = "22222222-2222-4222-8222-222222222222",
  lease = "33333333-3333-4333-8333-333333333333";
const input: ArticleSkillInput = {
  article: { id: articleId, title: "Test guide", body_md: "Example", hero_url: null },
  product: { id, slug: "kit", title: "Kit" },
  articleVersion: "2026-11-25T03:00:00Z",
  sourceFingerprint: "a".repeat(64),
};
const fingerprint = evaluateArticleSkills(input).fingerprint;
type DB = Parameters<typeof recordArticleSkills>[0];
const client = (rpc: ReturnType<typeof vi.fn>, from = vi.fn()) => ({ rpc, from }) as unknown as DB;
describe("article skill RPC receipt boundary", () => {
  it("rejects invalid article id without querying", async () => {
    const rpc = vi.fn();
    expect(
      await recordArticleSkills(client(rpc), {
        ...input,
        article: { ...input.article, id: "bad" },
      }),
    ).toEqual({ state: "unavailable" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("verifies persisted receipt identity and fingerprint", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: { id, state: "passed", fingerprint }, error: null });
    expect(await recordArticleSkills(client(rpc), input)).toEqual({
      id,
      state: "passed",
      fingerprint,
    });
    expect(rpc).toHaveBeenCalledWith(
      "omni_article_skill_enqueue",
      expect.objectContaining({ p_article: articleId, p_fingerprint: fingerprint }),
    );
    rpc.mockResolvedValue({
      data: { id, state: "passed", fingerprint: "b".repeat(64) },
      error: null,
    });
    expect(await recordArticleSkills(client(rpc), input)).toEqual({ state: "stale" });
    rpc.mockResolvedValue({ data: { id, state: "made_up", fingerprint }, error: null });
    expect(await recordArticleSkills(client(rpc), input)).toEqual({ state: "unavailable" });
    rpc.mockResolvedValue({ data: { state: "stale" }, error: null });
    expect(await recordArticleSkills(client(rpc), input)).toEqual({ state: "stale" });
  });
  it("rejects malformed review lease before provider or article reads", async () => {
    const rpc = vi.fn().mockResolvedValue({
        data: { id, state: "reviewing", lease_token: "not-a-uuid" },
        error: null,
      }),
      from = vi.fn(),
      request = vi.fn();
    expect(
      await reviewNextArticleSkill(
        client(rpc, from),
        {
          LOVABLE_API_KEY: "test-only",
          ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
          ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
        },
        request,
      ),
    ).toEqual({ state: "unavailable", reason: "invalid_review_claim" });
    expect(from).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
  it("distinguishes idle from a failed claim", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    expect(
      await reviewNextArticleSkill(
        client(rpc),
        {
          LOVABLE_API_KEY: "test-only",
          ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
          ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
        },
        vi.fn(),
      ),
    ).toEqual({ state: "idle" });
    rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    expect(
      await reviewNextArticleSkill(
        client(rpc),
        {
          LOVABLE_API_KEY: "test-only",
          ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
          ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
        },
        vi.fn(),
      ),
    ).toEqual({ state: "unavailable", reason: "review_claim_failed" });
  });
  it("requires a matching finish receipt for the claimed article", async () => {
    const claim = {
      id,
      article_id: articleId,
      article_version: input.articleVersion,
      source_fingerprint: input.sourceFingerprint,
      fingerprint,
      lease_token: lease,
      state: "reviewing",
    };
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: claim, error: null })
      .mockResolvedValueOnce({ data: { id: articleId, fingerprint, state: "stale" }, error: null });
    const from = vi.fn(() => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }));
    const request = vi.fn();
    expect(
      await reviewNextArticleSkill(
        client(rpc, from),
        {
          LOVABLE_API_KEY: "test-only",
          ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
          ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
        },
        request,
      ),
    ).toEqual({ state: "receipt_unavailable" });
    expect(rpc).toHaveBeenCalledWith(
      "omni_article_skill_finish",
      expect.objectContaining({ p_id: id, p_lease: lease, p_state: "stale" }),
    );
    expect(request).not.toHaveBeenCalled();
  });
});
